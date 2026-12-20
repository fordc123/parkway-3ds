// Host-side test for the chase rules. Builds with any C compiler:
//   cc -std=c11 -I source tests/test_chase.c source/chase.c -lm -o test_chase
#include <assert.h>
#include <math.h>
#include <stdio.h>
#include "chase.h"

static int run_until_done(ChaseState* s, int max_frames, float stick_toward) {
    ChaseInput go = { .confirm = true };
    chase_update(s, &go, 1.0f / 30.0f);
    assert(s->phase == CHASE_RUNNING);
    for (int i = 0; i < max_frames; i++) {
        ChaseInput in = {0};
        if (stick_toward) {
            float dx = s->runner.x - s->player.x, dz = s->runner.z - s->player.z;
            float d = sqrtf(dx * dx + dz * dz);
            in.stick_x = dx / d;
            in.stick_y = -dz / d;
            in.dash = true;
        }
        chase_update(s, &in, 1.0f / 30.0f);
        if (s->phase != CHASE_RUNNING) return i;
    }
    return max_frames;
}

int main(void) {
    ChaseState s = {0};
    chase_reset(&s);
    assert(s.phase == CHASE_INTRO);

    // Standing still: the runner never gets tagged and time runs out.
    run_until_done(&s, 30 * 70, 0.0f);
    assert(s.phase == CHASE_TIMEUP);

    // Chasing straight at the runner should eventually win within the limit.
    chase_reset(&s);
    int frames = run_until_done(&s, 30 * 70, 1.0f);
    printf("pursuit caught the runner after %.1f s\n", frames / 30.0f);
    assert(s.phase == CHASE_WON);

    // Both actors always stay inside the arena.
    assert(sqrtf(s.player.x * s.player.x + s.player.z * s.player.z) <= ARENA_RADIUS);
    assert(sqrtf(s.runner.x * s.runner.x + s.runner.z * s.runner.z) <= ARENA_RADIUS);

    // A press after the result restarts the round.
    ChaseInput again = { .confirm = true };
    chase_update(&s, &again, 1.0f / 30.0f);
    assert(s.phase == CHASE_INTRO);
    puts("chase tests passed");
    return 0;
}
