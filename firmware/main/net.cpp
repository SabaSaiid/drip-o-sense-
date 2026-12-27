#include "net.h"

#include <atomic>
#include <cstdio>
#include <cstring>
#include <ctime>
#include <string>

#include "cJSON.h"
#include "esp_event.h"
#include "esp_netif.h"
#include "esp_netif_sntp.h"
#include "esp_wifi.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "mqtt_client.h"
#include "sdkconfig.h"

namespace net {
namespace {
esp_mqtt_client_handle_t client;
std::atomic<bool> connected{false};
QueueHandle_t configs;

#define TOPIC(leaf) "ds/" CONFIG_DS_SERIAL "/" leaf

long long epoch_ms() {
    const time_t now = time(nullptr);
    return now > 1700000000 ? static_cast<long long>(now) * 1000 : 0;  // 0 = clock not set, hub stamps it
}

void on_config(const char* data, int len) {
    cJSON* root = cJSON_ParseWithLength(data, len);
    const cJSON* v = cJSON_GetObjectItem(root, "v");
    const cJSON* profile = cJSON_GetObjectItem(root, "profile");
    const cJSON* rate = cJSON_GetObjectItem(root, "expectedMlH");
    const cJSON* low = cJSON_GetObjectItem(root, "lowMl");
    if (cJSON_IsNumber(v) && v->valueint == 1 && cJSON_IsNumber(profile) && cJSON_IsNumber(rate) && cJSON_IsNumber(low)) {
        ds::Config c{profile->valueint, static_cast<float>(rate->valuedouble), static_cast<float>(low->valuedouble)};
        xQueueOverwrite(configs, &c);
    }
    cJSON_Delete(root);
}

void on_mqtt(void*, esp_event_base_t, int32_t id, void* data) {
    auto* e = static_cast<esp_mqtt_event_handle_t>(data);
    if (id == MQTT_EVENT_CONNECTED) {
        connected = true;
        esp_mqtt_client_subscribe(client, TOPIC("config"), 1);
        esp_mqtt_client_publish(client, TOPIC("status"), "{\"online\":true}", 0, 1, 1);
    } else if (id == MQTT_EVENT_DISCONNECTED) {
        connected = false;
    } else if (id == MQTT_EVENT_DATA && e->data_len == e->total_data_len) {
        on_config(e->data, e->data_len);
    }
}

void on_wifi(void*, esp_event_base_t base, int32_t id, void*) {
    if (base == WIFI_EVENT && (id == WIFI_EVENT_STA_START || id == WIFI_EVENT_STA_DISCONNECTED)) esp_wifi_connect();
}
}  // namespace

void init() {
    configs = xQueueCreate(1, sizeof(ds::Config));
    if (!strlen(CONFIG_DS_WIFI_SSID) || !strlen(CONFIG_DS_MQTT_URI)) return;

    ESP_ERROR_CHECK(esp_netif_init());
    ESP_ERROR_CHECK(esp_event_loop_create_default());
    esp_netif_create_default_wifi_sta();
    const wifi_init_config_t init_cfg = WIFI_INIT_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(esp_wifi_init(&init_cfg));
    ESP_ERROR_CHECK(esp_event_handler_register(WIFI_EVENT, ESP_EVENT_ANY_ID, on_wifi, nullptr));
    wifi_config_t wifi = {};
    strlcpy(reinterpret_cast<char*>(wifi.sta.ssid), CONFIG_DS_WIFI_SSID, sizeof wifi.sta.ssid);
    strlcpy(reinterpret_cast<char*>(wifi.sta.password), CONFIG_DS_WIFI_PASSWORD, sizeof wifi.sta.password);
    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));
    ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_STA, &wifi));
    ESP_ERROR_CHECK(esp_wifi_start());
    const esp_sntp_config_t sntp = ESP_NETIF_SNTP_DEFAULT_CONFIG("pool.ntp.org");
    esp_netif_sntp_init(&sntp);

    static std::string ca = CONFIG_DS_MQTT_CA_PEM;
    for (size_t at; (at = ca.find("\\n")) != std::string::npos;) ca.replace(at, 2, "\n");
    esp_mqtt_client_config_t cfg = {};
    cfg.broker.address.uri = CONFIG_DS_MQTT_URI;
    if (!ca.empty()) cfg.broker.verification.certificate = ca.c_str();
    cfg.credentials.username = CONFIG_DS_SERIAL;
    cfg.credentials.client_id = CONFIG_DS_SERIAL;
    cfg.credentials.authentication.password = CONFIG_DS_MQTT_PASSWORD;
    cfg.session.last_will.topic = TOPIC("status");
    cfg.session.last_will.msg = "{\"online\":false}";
    cfg.session.last_will.qos = 1;
    cfg.session.last_will.retain = 1;
    client = esp_mqtt_client_init(&cfg);
    ESP_ERROR_CHECK(esp_mqtt_client_register_event(client, MQTT_EVENT_ANY, on_mqtt, nullptr));
    ESP_ERROR_CHECK(esp_mqtt_client_start(client));
}

bool online() { return connected; }

bool take_config(ds::Config& config) { return configs && xQueueReceive(configs, &config, 0) == pdTRUE; }

void publish_state(const ds::Reading& r, const char* state, int battery) {
    if (!connected) return;
    char rate[16] = "null", left[16] = "null", msg[200];
    if (r.rate_valid) snprintf(rate, sizeof rate, "%.1f", r.rate_ml_h);
    if (r.minutes_left >= 0) snprintf(left, sizeof left, "%.0f", r.minutes_left);
    snprintf(msg, sizeof msg,
             "{\"v\":1,\"at\":%lld,\"volumeMl\":%.1f,\"rateMlH\":%s,\"minutesLeft\":%s,\"state\":\"%s\",\"battery\":%d}",
             epoch_ms(), r.volume_ml, rate, left, state, battery);
    esp_mqtt_client_publish(client, TOPIC("state"), msg, 0, 0, 0);
}

void publish_alarm(unsigned seq, const char* type, bool active) {
    if (!client) return;
    char msg[140];
    snprintf(msg, sizeof msg, "{\"v\":1,\"seq\":%u,\"type\":\"%s\",\"at\":%lld,\"active\":%s}", seq, type, epoch_ms(),
             active ? "true" : "false");
    esp_mqtt_client_enqueue(client, TOPIC("alarm"), msg, 0, 1, 0, true);  // queued while offline
}
}  // namespace net
