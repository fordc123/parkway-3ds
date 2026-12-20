// Chase minigame logic: the player tries to tag a fleeing runner inside a
// round arena before time runs out. Pure C with no 3DS dependencies, so the
// rules can be unit-tested on a PC.
#pragma once
#include <stdbool.h>

#define ARENA_RADIUS 18.0f
#define CHASE_TIME_LIMIT 60.0f
#define TAG_DISTANCE 1.2f

typedef struct {
    float x, z;     // position on the ground plane, metres
    float facing;   // radians, 0 = facing -Z
    float speed;    // current speed, m/s (for animation later)
} Actor;

typedef enum {
    CHASE_INTRO,    // waiting for the player to press A
    CHASE_RUNNING,
    CHASE_WON,
    CHASE_TIMEUP,
} ChasePhase;

typedef struct {
    float stick_x, stick_y; // circle pad, -1..1, +y = forward
    bool dash;              // held
    bool confirm;           // pressed this frame
} ChaseInput;

typedef struct {
    Actor player, runner;
    ChasePhase phase;
    float time_left;
    float stamina;          // 0..1, dash drains it
    float burst_cooldown;   // runner's sprint cooldown, seconds
    float burst_time;       // runner's sprint time left, seconds
    unsigned rng;
} ChaseState;

void chase_reset(ChaseState* s);
void chase_update(ChaseState* s, const ChaseInput* in, float dt);
float chase_distance(const ChaseState* s);
