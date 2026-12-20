#include "chase.h"
#include <math.h>

// Tuning values are placeholders. They get replaced with numbers measured
// from the original tutorial (see docs/chase-notes.md) during milestone 1.
#define PLAYER_WALK   6.0f
#define PLAYER_DASH  10.0f
#define STAMINA_DRAIN 0.45f  // per second while dashing
#define STAMINA_REGEN 0.25f  // per second otherwise
#define RUNNER_SPEED  5.5f
#define RUNNER_BURST  8.5f
#define BURST_TRIGGER 3.0f   // runner sprints when the player is this close
#define BURST_LENGTH  0.8f
#define BURST_COOLDOWN 2.5f
#define EDGE_BAND     4.0f   // runner starts curving away from the wall here
#define DEADZONE      0.15f

static float clampf(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }

static unsigned next_rand(unsigned* r) {
    *r = *r * 1664525u + 1013904223u;
    return *r >> 8;
}

static void keep_in_arena(Actor* a) {
    float r = sqrtf(a->x * a->x + a->z * a->z);
    float max_r = ARENA_RADIUS - 0.5f;
    if (r > max_r) {
        a->x *= max_r / r;
        a->z *= max_r / r;
    }
}

void chase_reset(ChaseState* s) {
    unsigned rng = s->rng ? s->rng : 0x1234567u;
    *s = (ChaseState){0};
    s->rng = rng;
    s->player = (Actor){ .x = 0.0f, .z = 6.0f, .facing = 0.0f };
    s->runner = (Actor){ .x = 0.0f, .z = -4.0f, .facing = 3.14159265f };
    s->phase = CHASE_INTRO;
    s->time_left = CHASE_TIME_LIMIT;
    s->stamina = 1.0f;
}

float chase_distance(const ChaseState* s) {
    float dx = s->runner.x - s->player.x, dz = s->runner.z - s->player.z;
    return sqrtf(dx * dx + dz * dz);
}

static void update_player(ChaseState* s, const ChaseInput* in, float dt) {
    float sx = in->stick_x, sy = in->stick_y;
    float mag = sqrtf(sx * sx + sy * sy);
    bool dashing = in->dash && s->stamina > 0.05f && mag > DEADZONE;

    s->stamina = clampf(s->stamina + (dashing ? -STAMINA_DRAIN : STAMINA_REGEN) * dt, 0.0f, 1.0f);

    if (mag < DEADZONE) {
        s->player.speed = 0.0f;
        return;
    }
    if (mag > 1.0f) { sx /= mag; sy /= mag; mag = 1.0f; }

    float speed = (dashing ? PLAYER_DASH : PLAYER_WALK) * mag;
    // Stick up moves toward -Z (away from the camera).
    float dx = sx / mag, dz = -sy / mag;
    s->player.x += dx * speed * dt;
    s->player.z += dz * speed * dt;
    s->player.facing = atan2f(dx, -dz);
    s->player.speed = speed;
    keep_in_arena(&s->player);
}

static void update_runner(ChaseState* s, float dt) {
    Actor* r = &s->runner;
    float fx = r->x - s->player.x, fz = r->z - s->player.z;
    float d = sqrtf(fx * fx + fz * fz);
    if (d < 0.001f) { fx = 1.0f; fz = 0.0f; d = 1.0f; }
    fx /= d; fz /= d;

    // Near the wall, blend in a sideways run so the runner circles the arena
    // instead of pinning itself against the edge.
    float rad = sqrtf(r->x * r->x + r->z * r->z);
    float w = clampf((rad - (ARENA_RADIUS - EDGE_BAND)) / EDGE_BAND, 0.0f, 1.0f);
    if (w > 0.0f && rad > 0.001f) {
        float nx = r->x / rad, nz = r->z / rad;   // outward normal
        float tx = -nz, tz = nx;                   // tangent
        if (tx * fx + tz * fz < 0.0f) { tx = -tx; tz = -tz; }
        fx = fx * (1.0f - w) + tx * w - nx * w * 0.5f;
        fz = fz * (1.0f - w) + tz * w - nz * w * 0.5f;
        float m = sqrtf(fx * fx + fz * fz);
        if (m > 0.001f) { fx /= m; fz /= m; }
    }

    s->burst_cooldown -= dt;
    s->burst_time -= dt;
    if (d < BURST_TRIGGER && s->burst_cooldown <= 0.0f) {
        s->burst_time = BURST_LENGTH;
        s->burst_cooldown = BURST_COOLDOWN + (float)(next_rand(&s->rng) % 100) / 100.0f;
    }

    float speed = s->burst_time > 0.0f ? RUNNER_BURST : RUNNER_SPEED;
    // Ease off when the player is far away so the chase stays readable.
    if (d > 10.0f) speed *= 0.6f;

    r->x += fx * speed * dt;
    r->z += fz * speed * dt;
    r->facing = atan2f(fx, -fz);
    r->speed = speed;
    keep_in_arena(r);
}

void chase_update(ChaseState* s, const ChaseInput* in, float dt) {
    switch (s->phase) {
    case CHASE_INTRO:
        if (in->confirm) s->phase = CHASE_RUNNING;
        break;
    case CHASE_RUNNING:
        update_player(s, in, dt);
        update_runner(s, dt);
        s->time_left -= dt;
        if (chase_distance(s) < TAG_DISTANCE) {
            s->phase = CHASE_WON;
        } else if (s->time_left <= 0.0f) {
            s->time_left = 0.0f;
            s->phase = CHASE_TIMEUP;
        }
        break;
    case CHASE_WON:
    case CHASE_TIMEUP:
        if (in->confirm) chase_reset(s);
        break;
    }
}
