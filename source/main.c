// Parkway 3DS: unofficial homebrew engine. Contains no game data.
// Milestone 1: the opening chase, at a locked 30 fps on New 3DS.
#include <3ds.h>
#include <citro3d.h>
#include <stdio.h>
#include "chase.h"
#include "pack.h"
#include "render.h"

#define PACK_PATH "sdmc:/3ds/parkway/data/tutorial.pk"
#define TARGET_FPS 30.0f
#define STICK_RANGE 156.0f

static const char* phase_text(ChasePhase p) {
    switch (p) {
    case CHASE_INTRO:   return "Press A to start the chase.     ";
    case CHASE_RUNNING: return "Catch the runner!               ";
    case CHASE_WON:     return "Caught! Press A to play again. ";
    case CHASE_TIMEUP:  return "Time's up. Press A to retry.    ";
    }
    return "";
}

int main(void) {
    bool fast = false;
    APT_CheckNew3DS(&fast);
    if (fast) osSetSpeedupEnable(true); // 804 MHz + L2 cache on New 3DS

    gfxInitDefault();
    gfxSet3D(false); // stereo off for the 30 fps target
    PrintConsole bottom;
    consoleInit(GFX_BOTTOM, &bottom);

    C3D_Init(C3D_DEFAULT_CMDBUF_SIZE);
    C3D_FrameRate(TARGET_FPS);
    render_init();

    Pack pack;
    bool have_pack = pack_open(&pack, PACK_PATH);

    ChaseState state = {0};
    chase_reset(&state);

    float worst_ms = 0.0f;
    u32 frame = 0;

    while (aptMainLoop()) {
        hidScanInput();
        u32 down = hidKeysDown(), held = hidKeysHeld();
        if (down & KEY_START) break;
        if (down & KEY_SELECT) worst_ms = 0.0f;

        circlePosition cp;
        hidCircleRead(&cp);
        ChaseInput in = {
            .stick_x = cp.dx / STICK_RANGE,
            .stick_y = cp.dy / STICK_RANGE,
            .dash = (held & KEY_B) != 0,
            .confirm = (down & KEY_A) != 0,
        };

        u64 t0 = svcGetSystemTick();
        chase_update(&state, &in, 1.0f / TARGET_FPS);
        float logic_ms = (svcGetSystemTick() - t0) / (float)CPU_TICKS_PER_MSEC;

        C3D_FrameBegin(C3D_FRAME_SYNCDRAW);
        render_frame(&state);
        C3D_FrameEnd(0);

        float cpu_ms = C3D_GetProcessingTime();
        float gpu_ms = C3D_GetDrawingTime();
        float frame_ms = cpu_ms > gpu_ms ? cpu_ms : gpu_ms;
        if (frame > 30 && frame_ms > worst_ms) worst_ms = frame_ms;
        frame++;

        printf("\x1b[1;1HParkway 3DS  milestone 1 (stand-ins)\n");
        printf("\x1b[3;1H%s\n", phase_text(state.phase));
        printf("\x1b[4;1HTime %4.1fs  Stamina %3d%%   \n", state.time_left, (int)(state.stamina * 100));
        printf("\x1b[5;1HDistance %5.2fm   \n", chase_distance(&state));
        printf("\x1b[8;1HCPU   %5.2f ms (logic %5.1f us)   \n", cpu_ms, logic_ms * 1000.0f);
        printf("\x1b[9;1HGPU   %5.2f ms   \n", gpu_ms);
        printf("\x1b[10;1HWorst %5.2f ms  gate 28.00   \n", worst_ms);
        printf("\x1b[11;1H%s CPU %s  \n", worst_ms <= 28.0f ? "PASS" : "OVER", fast ? "804MHz" : "268MHz");
        printf("\x1b[13;1HAsset pack: %s   \n", have_pack ? "found" : "not found (using stand-ins)");
        printf("\x1b[28;1HA start/retry  B dash  SELECT reset worst  START quit");
    }

    if (have_pack) pack_close(&pack);
    render_exit();
    C3D_Fini();
    gfxExit();
    return 0;
}
