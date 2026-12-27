idf_component_register(SRCS "main.cpp" "board.cpp" "net.cpp" INCLUDE_DIRS "."
    REQUIRES core driver esp_adc esp_wifi esp_event esp_netif nvs_flash mqtt json esp_timer esp_system)
