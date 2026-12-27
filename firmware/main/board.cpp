#include "board.h"

#include <cstring>
#include <initializer_list>

#include "driver/gpio.h"
#include "driver/i2c_master.h"
#include "ds/params.h"
#include "esp_adc/adc_oneshot.h"
#include "esp_log.h"
#include "esp_rom_sys.h"
#include "freertos/FreeRTOS.h"
#include "nvs.h"
#include "sdkconfig.h"

using namespace ds::params;

namespace board {
namespace {
constexpr gpio_num_t pin(int n) { return static_cast<gpio_num_t>(n); }
int32_t offset = 0;
adc_oneshot_unit_handle_t adc;
i2c_master_dev_handle_t oled;
portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;
int32_t last_raw = 0;

// 5x7 glyphs, one byte per column, bit 0 at the top.
struct Glyph { char c; uint8_t col[5]; };
constexpr Glyph FONT[] = {
    {'0', {0x3E, 0x51, 0x49, 0x45, 0x3E}}, {'1', {0x00, 0x42, 0x7F, 0x40, 0x00}}, {'2', {0x42, 0x61, 0x51, 0x49, 0x46}},
    {'3', {0x21, 0x41, 0x45, 0x4B, 0x31}}, {'4', {0x18, 0x14, 0x12, 0x7F, 0x10}}, {'5', {0x27, 0x45, 0x45, 0x45, 0x39}},
    {'6', {0x3C, 0x4A, 0x49, 0x49, 0x30}}, {'7', {0x01, 0x71, 0x09, 0x05, 0x03}}, {'8', {0x36, 0x49, 0x49, 0x49, 0x36}},
    {'9', {0x06, 0x49, 0x49, 0x29, 0x1E}}, {'A', {0x7E, 0x11, 0x11, 0x11, 0x7E}}, {'B', {0x7F, 0x49, 0x49, 0x49, 0x36}},
    {'C', {0x3E, 0x41, 0x41, 0x41, 0x22}}, {'D', {0x7F, 0x41, 0x41, 0x22, 0x1C}}, {'E', {0x7F, 0x49, 0x49, 0x49, 0x41}},
    {'F', {0x7F, 0x09, 0x09, 0x09, 0x01}}, {'G', {0x3E, 0x41, 0x49, 0x49, 0x7A}}, {'H', {0x7F, 0x08, 0x08, 0x08, 0x7F}},
    {'I', {0x00, 0x41, 0x7F, 0x41, 0x00}}, {'J', {0x20, 0x40, 0x41, 0x3F, 0x01}}, {'K', {0x7F, 0x08, 0x14, 0x22, 0x41}},
    {'L', {0x7F, 0x40, 0x40, 0x40, 0x40}}, {'M', {0x7F, 0x02, 0x0C, 0x02, 0x7F}}, {'N', {0x7F, 0x04, 0x08, 0x10, 0x7F}},
    {'O', {0x3E, 0x41, 0x41, 0x41, 0x3E}}, {'P', {0x7F, 0x09, 0x09, 0x09, 0x06}}, {'Q', {0x3E, 0x41, 0x51, 0x21, 0x5E}},
    {'R', {0x7F, 0x09, 0x19, 0x29, 0x46}}, {'S', {0x46, 0x49, 0x49, 0x49, 0x31}}, {'T', {0x01, 0x01, 0x7F, 0x01, 0x01}},
    {'U', {0x3F, 0x40, 0x40, 0x40, 0x3F}}, {'V', {0x1F, 0x20, 0x40, 0x20, 0x1F}}, {'W', {0x3F, 0x40, 0x38, 0x40, 0x3F}},
    {'X', {0x63, 0x14, 0x08, 0x14, 0x63}}, {'Y', {0x07, 0x08, 0x70, 0x08, 0x07}}, {'Z', {0x61, 0x51, 0x49, 0x45, 0x43}},
    {'.', {0x00, 0x60, 0x60, 0x00, 0x00}}, {':', {0x00, 0x36, 0x36, 0x00, 0x00}}, {'-', {0x08, 0x08, 0x08, 0x08, 0x08}},
    {'/', {0x20, 0x10, 0x08, 0x04, 0x02}}, {'%', {0x23, 0x13, 0x08, 0x64, 0x62}},
};

void command(uint8_t c) {
    const uint8_t buf[2] = {0x00, c};
    if (oled) i2c_master_transmit(oled, buf, 2, 50);
}

int32_t shift_in() {
    int32_t v = 0;
    portENTER_CRITICAL(&mux);  // SCK held high for over 60 us would power the HX711 down
    for (int i = 0; i < 25; ++i) {  // 24 data bits plus one pulse: channel A, gain 128
        gpio_set_level(pin(PIN_HX_SCK), 1);
        esp_rom_delay_us(1);
        if (i < 24) v = (v << 1) | gpio_get_level(pin(PIN_HX_DT));
        gpio_set_level(pin(PIN_HX_SCK), 0);
        esp_rom_delay_us(1);
    }
    portEXIT_CRITICAL(&mux);
    return (v & 0x800000) ? v - 0x1000000 : v;
}
}  // namespace

void init() {
    for (int p : {PIN_HX_SCK, PIN_BUZZER, PIN_LED_OK, PIN_LED_ALARM}) {
        gpio_reset_pin(pin(p));
        gpio_set_direction(pin(p), GPIO_MODE_OUTPUT);
        gpio_set_level(pin(p), 0);
    }
    gpio_set_direction(pin(PIN_HX_DT), GPIO_MODE_INPUT);
    gpio_set_direction(pin(PIN_BUTTON), GPIO_MODE_INPUT);
    gpio_set_pull_mode(pin(PIN_BUTTON), GPIO_PULLUP_ONLY);

    nvs_handle_t nvs;
    if (nvs_open("ds", NVS_READONLY, &nvs) == ESP_OK) {
        nvs_get_i32(nvs, "offset", &offset);
        nvs_close(nvs);
    }

    const adc_oneshot_unit_init_cfg_t unit = {.unit_id = ADC_UNIT_1, .clk_src = ADC_RTC_CLK_SRC_DEFAULT,
                                              .ulp_mode = ADC_ULP_MODE_DISABLE};
    ESP_ERROR_CHECK(adc_oneshot_new_unit(&unit, &adc));
    const adc_oneshot_chan_cfg_t chan = {.atten = ADC_ATTEN_DB_12, .bitwidth = ADC_BITWIDTH_12};
    ESP_ERROR_CHECK(adc_oneshot_config_channel(adc, ADC_CHANNEL_6, &chan));  // GPIO34

    i2c_master_bus_config_t bus_cfg = {};
    bus_cfg.i2c_port = I2C_NUM_0;
    bus_cfg.sda_io_num = pin(PIN_OLED_SDA);
    bus_cfg.scl_io_num = pin(PIN_OLED_SCL);
    bus_cfg.clk_source = I2C_CLK_SRC_DEFAULT;
    bus_cfg.flags.enable_internal_pullup = true;
    i2c_master_bus_handle_t bus;
    ESP_ERROR_CHECK(i2c_new_master_bus(&bus_cfg, &bus));
    i2c_device_config_t dev = {};
    dev.dev_addr_length = I2C_ADDR_BIT_LEN_7;
    dev.device_address = 0x3C;
    dev.scl_speed_hz = 400000;
    if (i2c_master_bus_add_device(bus, &dev, &oled) != ESP_OK) oled = nullptr;
    for (uint8_t c : {0xAE, 0x8D, 0x14, 0x20, 0x02, 0xA1, 0xC8, 0xAF}) command(c);  // SSD1306, page mode
    uint8_t blank[129] = {0x40};
    for (int page = 0; page < 8; ++page) {
        command(0xB0 + page);
        command(0x00);
        command(0x10);
        if (oled) i2c_master_transmit(oled, blank, sizeof blank, 50);
    }
}

bool read_grams(float& grams) {
    static_assert(CONFIG_DS_COUNTS_PER_KG != 0, "CONFIG_DS_COUNTS_PER_KG must be non-zero");
    if (gpio_get_level(pin(PIN_HX_DT))) return false;  // no conversion ready
    last_raw = shift_in();
    grams = static_cast<float>(last_raw - offset) * 1000.0f / CONFIG_DS_COUNTS_PER_KG;
    return true;
}

void zero() {
    offset = last_raw;
    nvs_handle_t nvs;
    if (nvs_open("ds", NVS_READWRITE, &nvs) == ESP_OK) {
        nvs_set_i32(nvs, "offset", offset);
        nvs_commit(nvs);
        nvs_close(nvs);
    }
}

bool button_down() { return gpio_get_level(pin(PIN_BUTTON)) == 0; }

int battery_percent() {
    int raw = 0;
    if (adc_oneshot_read(adc, ADC_CHANNEL_6, &raw) != ESP_OK) return 100;
    const float volts = raw / 4095.0f * 3.3f * 2.0f;  // 1:1 divider, uncalibrated
    const int pct = static_cast<int>((volts - 3.3f) / (4.2f - 3.3f) * 100);
    return pct < 0 ? 0 : pct > 100 ? 100 : pct;
}

void outputs(bool buzzer, bool led_ok, bool led_alarm) {
    gpio_set_level(pin(PIN_BUZZER), buzzer);
    gpio_set_level(pin(PIN_LED_OK), led_ok);
    gpio_set_level(pin(PIN_LED_ALARM), led_alarm);
}

void show(const char* line1, const char* line2, const char* line3, const char* line4) {
    const char* lines[4] = {line1, line2, line3, line4};
    for (int row = 0; row < 4; ++row) {
        command(0xB0 + row * 2);
        command(0x00);
        command(0x10);
        uint8_t buf[129] = {0x40};
        const size_t n = strnlen(lines[row], 21);
        for (size_t i = 0; i < n; ++i)
            for (const Glyph& g : FONT)
                if (g.c == lines[row][i]) memcpy(&buf[1 + i * 6], g.col, 5);
        if (oled) i2c_master_transmit(oled, buf, sizeof buf, 50);
    }
}
}  // namespace board
