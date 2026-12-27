#include <cmath>
#include <cstdio>

#include "board.h"
#include "ds/monitor.h"
#include "esp_log.h"
#include "esp_task_wdt.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "net.h"
#include "nvs.h"
#include "nvs_flash.h"
#include "sdkconfig.h"

using namespace ds;

namespace {
const char* TAG = "ds";
constexpr struct { uint8_t bit; const char* type; const char* text; } ALARMS[] = {
    {SENSOR_FAULT, "sensor_fault", "SENSOR FAULT"}, {CRITICAL_EMPTY, "critical_empty", "BAG EMPTY"},
    {NO_FLOW, "no_flow", "NO FLOW"},                {FAST_FLOW, "fast_flow", "FLOW TOO FAST"},
    {NEARLY_EMPTY, "nearly_empty", "NEARLY EMPTY"}, {LOW_BATTERY, "low_battery", "LOW BATTERY"},
    {DISTURBED, "disturbed", "DISTURBED"},
};
Monitor monitor;
unsigned seq = 0;
uint8_t previous = 0;

void report_changes(uint8_t now_bits, double now_s) {
    for (const auto& a : ALARMS) {
        if ((now_bits ^ previous) & a.bit) {
            const bool active = now_bits & a.bit;
            ESP_LOGI(TAG, "t=%.0f alarm %s %s", now_s, a.type, active ? "raised" : "cleared");
            net::publish_alarm(++seq, a.type, active);
            nvs_handle_t nvs;  // sequence numbers must stay unique across reboots
            if (nvs_open("ds", NVS_READWRITE, &nvs) == ESP_OK) {
                nvs_set_u32(nvs, "seq", seq);
                nvs_commit(nvs);
                nvs_close(nvs);
            }
        }
    }
    previous = now_bits;
}

#if CONFIG_DS_SIM
// A 90 mL fill at 100 mL/h that blocks for 5 minutes and then runs dry, in accelerated time.
void run_scripted_bag() {
    const auto& p = params::PROFILES[0];
    monitor.start({0, 100, params::LOW_ML}, 0);
    float ml = 90;
    for (long i = 1; i <= 40000; ++i) {
        const double t = i / 10.0;
        const bool blocked = t > 600 && t < 900;
        if (!blocked) ml = std::fmax(0.0f, ml - 100.0f / 36000.0f);
        monitor.sample(p.empty_g + ml * p.density, t);
        monitor.tick(t);
        report_changes(monitor.reading().alarms, t);
        if (i % 3000 == 0) {
            const Reading& r = monitor.reading();
            ESP_LOGI(TAG, "t=%.0f volume=%.1f rate=%.1f left=%.0f", t, r.volume_ml, r.rate_ml_h, r.minutes_left);
            vTaskDelay(1);
        }
    }
    ESP_LOGI(TAG, "SIM DONE");
}
#endif
}  // namespace

extern "C" void app_main() {
    esp_err_t err = nvs_flash_init();
    if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        ESP_ERROR_CHECK(nvs_flash_erase());
        err = nvs_flash_init();
    }
    ESP_ERROR_CHECK(err);

#if CONFIG_DS_SIM
    run_scripted_bag();
    return;
#endif

    nvs_handle_t nvs;
    if (nvs_open("ds", NVS_READONLY, &nvs) == ESP_OK) {
        nvs_get_u32(nvs, "seq", reinterpret_cast<uint32_t*>(&seq));
        nvs_close(nvs);
    }
    board::init();
    // Start-up self-test: sound and light so a dead buzzer is noticed.
    board::outputs(true, true, true);
    vTaskDelay(pdMS_TO_TICKS(300));
    board::outputs(false, false, false);
    // Zeroing is deliberate: hold the button while powering on, with nothing on the hook.
    if (board::button_down()) {
        float grams = 0;
        board::show("ZEROING", "EMPTY THE HOOK", "", "");
        vTaskDelay(pdMS_TO_TICKS(2000));
        while (!board::read_grams(grams)) vTaskDelay(pdMS_TO_TICKS(20));
        board::zero();
        while (board::button_down()) vTaskDelay(pdMS_TO_TICKS(50));
    }
    net::init();
    ESP_ERROR_CHECK(esp_task_wdt_add(nullptr));

    Config config;
    bool was_down = false, held = false;
    int64_t down_at = 0, shown_at = 0, published_at = 0;

    for (;;) {
        const int64_t us = esp_timer_get_time();
        const double now = us / 1e6;
        float grams = 0;
        const bool fresh = board::read_grams(grams);
        if (fresh) monitor.sample(grams, now);

        if (net::take_config(config)) {
            monitor.configure(config);
            config = monitor.config();
        }

        // Short press: next bag type when idle, acknowledge when running. Hold 2 s: start or stop.
        const bool down = board::button_down();
        if (down && !was_down) down_at = us, held = false;
        if (down && !held && us - down_at > 2000000) {
            held = true;
            if (monitor.running()) {
                monitor.stop();
                report_changes(0, now);
            } else {
                monitor.start(config, now);
                monitor.set_battery(board::battery_percent());
            }
        }
        if (!down && was_down && !held && us - down_at > 30000) {
            if (monitor.running()) {
                monitor.acknowledge(now);
            } else {
                config.profile = (config.profile + 1) % params::PROFILE_COUNT;
            }
        }
        was_down = down;

        monitor.tick(now);
        const Reading& r = monitor.reading();
        report_changes(r.alarms, now);

        const bool alarming = r.alarms & ~DISTURBED;
        const bool beat = (us / 250000) % 2 == 0;
        board::outputs(monitor.buzzer_due(now) && beat, monitor.running() && !alarming, alarming && beat);

        if (us - shown_at > 1000000) {
            shown_at = us;
            const int battery = board::battery_percent();
            monitor.set_battery(battery);
            char l1[22], l2[22], l3[22], l4[22] = "";
            if (!monitor.running()) {
                snprintf(l1, sizeof l1, "%s", params::PROFILES[config.profile].name);
                for (char* c = l1; *c; ++c) *c = (*c >= 'a' && *c <= 'z') ? *c - 32 : *c;
                snprintf(l2, sizeof l2, "HOLD TO START");
                snprintf(l3, sizeof l3, "BATTERY %d%%", battery);
            } else {
                snprintf(l1, sizeof l1, "%.0f ML LEFT", r.volume_ml);
                if (r.rate_valid) snprintf(l2, sizeof l2, "%.0f ML/H", r.rate_ml_h);
                else snprintf(l2, sizeof l2, "MEASURING");
                if (r.minutes_left >= 0) snprintf(l3, sizeof l3, "%.0f MIN", r.minutes_left);
                else snprintf(l3, sizeof l3, "-- MIN");
                for (const auto& a : ALARMS)
                    if (r.alarms & a.bit) { snprintf(l4, sizeof l4, "%s", a.text); break; }
            }
            if (!net::online() && !l4[0]) snprintf(l4, sizeof l4, "OFFLINE");
            board::show(l1, l2, l3, l4);
            if (us - published_at > 5000000) {
                published_at = us;
                net::publish_state(r, !monitor.running() ? "idle" : alarming ? "alarm" : "monitoring", battery);
            }
        }
        esp_task_wdt_reset();
        vTaskDelay(pdMS_TO_TICKS(1000 / params::SAMPLE_HZ / 2));
    }
}
