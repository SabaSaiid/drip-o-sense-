// Ward Wi-Fi and MQTT. Alarms never depend on any of this.
#pragma once
#include "ds/monitor.h"

namespace net {
void init();  // does nothing when no Wi-Fi name is configured
bool online();
// Returns true once when the hub has sent new settings.
bool take_config(ds::Config& config);
void publish_state(const ds::Reading& reading, const char* state, int battery);
void publish_alarm(unsigned seq, const char* type, bool active);
}  // namespace net
