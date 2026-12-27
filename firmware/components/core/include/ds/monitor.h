// Hardware-free measurement and alarm logic. Time is passed in, so tests and simulations control it.
#pragma once
#include <cstdint>

#include "ds/params.h"

namespace ds {

enum Alarm : uint8_t {
    NEARLY_EMPTY = 1 << 0,
    CRITICAL_EMPTY = 1 << 1,
    NO_FLOW = 1 << 2,
    FAST_FLOW = 1 << 3,
    SENSOR_FAULT = 1 << 4,
    LOW_BATTERY = 1 << 5,
    DISTURBED = 1 << 6,
};

struct Config {
    int profile = 0;
    float expected_ml_h = 0;  // 0 = not set
    float low_ml = params::LOW_ML;
};

struct Reading {
    float volume_ml = 0;
    float rate_ml_h = 0;
    float minutes_left = -1;  // -1 = not yet reliable
    bool rate_valid = false;
    uint8_t alarms = 0;
};

class Monitor {
public:
    void start(const Config& config, double now_s);
    void stop();
    void configure(const Config& config);
    // Raw load on the cell in grams, at about params::SAMPLE_HZ.
    void sample(float grams, double now_s);
    // Call at least once a second, even with no samples, so a dead sensor is noticed.
    void tick(double now_s);
    void set_battery(int percent);
    void acknowledge(double now_s);

    bool running() const { return running_; }
    const Reading& reading() const { return reading_; }
    const Config& config() const { return config_; }
    bool buzzer_due(double now_s) const;

private:
    static constexpr int HISTORY = params::RATE_WINDOW_MAX_S;

    void second(float grams, double now_s);
    bool fit(double window_s, double now_s, float& ml_h) const;
    float recent_mean(int n) const;
    void restart_window(double now_s);
    float no_flow_period_s() const;
    void set(uint8_t bit, bool on);

    Config config_;
    Reading reading_;
    bool running_ = false;
    int battery_ = 100;

    float median_[5] = {};
    int median_n_ = 0;
    double bucket_start_ = 0;
    float bucket_sum_ = 0;
    int bucket_n_ = 0;
    double last_sample_ = 0;

    float t_[HISTORY] = {};  // seconds since epoch_
    float v_[HISTORY] = {};
    int head_ = 0;
    int count_ = 0;
    double epoch_ = 0;

    float last_g_ = 0;
    bool have_last_ = false;
    double disturbed_until_ = 0;
    float flow_ref_ml_ = 0;
    double flow_ref_at_ = -1;
    float stable_rate_ = 0;
    double fast_since_ = -1;
    double snooze_until_ = 0;
    uint8_t acked_ = 0;
};

}  // namespace ds
