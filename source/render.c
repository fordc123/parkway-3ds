// Placeholder renderer. Draws the arena floor, boundary posts and two
// stand-in characters built from spheres. Real meshes from the converted
// asset pack replace these in a later step.
#include <3ds.h>
#include <citro3d.h>
#include <math.h>
#include <string.h>
#include "render.h"
#include "vshader_shbin.h"

#define CLEAR_COLOR 0x8CB4D8FF

#define DISPLAY_TRANSFER_FLAGS \
    (GX_TRANSFER_FLIP_VERT(0) | GX_TRANSFER_OUT_TILED(0) | GX_TRANSFER_RAW_COPY(0) | \
     GX_TRANSFER_IN_FORMAT(GX_TRANSFER_FMT_RGBA8) | GX_TRANSFER_OUT_FORMAT(GX_TRANSFER_FMT_RGB8) | \
     GX_TRANSFER_SCALING(GX_TRANSFER_SCALE_NO))

typedef struct { float pos[3]; float nrm[3]; } Vertex;

typedef struct {
    Vertex* vbo;
    u16* ibo;
    int index_count;
} Mesh;

static C3D_RenderTarget* target;
static DVLB_s* vshader_dvlb;
static shaderProgram_s program;
static int uLoc_projection, uLoc_modelView, uLoc_baseColor, uLoc_lightDir;
static C3D_Mtx projection;
static Mesh sphere, floor_disc;

#define SPHERE_STACKS 10
#define SPHERE_SLICES 14
#define DISC_SEGMENTS 32

static void build_sphere(Mesh* m) {
    int nv = (SPHERE_STACKS + 1) * (SPHERE_SLICES + 1);
    int ni = SPHERE_STACKS * SPHERE_SLICES * 6;
    m->vbo = linearAlloc(nv * sizeof(Vertex));
    m->ibo = linearAlloc(ni * sizeof(u16));
    int v = 0;
    for (int i = 0; i <= SPHERE_STACKS; i++) {
        float phi = M_PI * i / SPHERE_STACKS;
        for (int j = 0; j <= SPHERE_SLICES; j++) {
            float th = 2.0f * M_PI * j / SPHERE_SLICES;
            float x = sinf(phi) * cosf(th), y = cosf(phi), z = sinf(phi) * sinf(th);
            m->vbo[v++] = (Vertex){ { x, y, z }, { x, y, z } };
        }
    }
    int k = 0;
    for (int i = 0; i < SPHERE_STACKS; i++) {
        for (int j = 0; j < SPHERE_SLICES; j++) {
            u16 a = i * (SPHERE_SLICES + 1) + j, b = a + SPHERE_SLICES + 1;
            m->ibo[k++] = a; m->ibo[k++] = a + 1; m->ibo[k++] = b;
            m->ibo[k++] = b; m->ibo[k++] = a + 1; m->ibo[k++] = b + 1;
        }
    }
    m->index_count = k;
}

static void build_disc(Mesh* m) {
    int nv = DISC_SEGMENTS + 1;
    int ni = DISC_SEGMENTS * 3;
    m->vbo = linearAlloc(nv * sizeof(Vertex));
    m->ibo = linearAlloc(ni * sizeof(u16));
    m->vbo[0] = (Vertex){ { 0, 0, 0 }, { 0, 1, 0 } };
    for (int i = 0; i < DISC_SEGMENTS; i++) {
        float th = 2.0f * M_PI * i / DISC_SEGMENTS;
        m->vbo[i + 1] = (Vertex){ { cosf(th), 0, sinf(th) }, { 0, 1, 0 } };
    }
    int k = 0;
    for (int i = 0; i < DISC_SEGMENTS; i++) {
        m->ibo[k++] = 0;
        m->ibo[k++] = 1 + (i + 1) % DISC_SEGMENTS;
        m->ibo[k++] = 1 + i;
    }
    m->index_count = k;
}

void render_init(void) {
    target = C3D_RenderTargetCreate(240, 400, GPU_RB_RGBA8, GPU_RB_DEPTH24_STENCIL8);
    C3D_RenderTargetSetOutput(target, GFX_TOP, GFX_LEFT, DISPLAY_TRANSFER_FLAGS);

    vshader_dvlb = DVLB_ParseFile((u32*)vshader_shbin, vshader_shbin_size);
    shaderProgramInit(&program);
    shaderProgramSetVsh(&program, &vshader_dvlb->DVLE[0]);
    C3D_BindProgram(&program);

    uLoc_projection = shaderInstanceGetUniformLocation(program.vertexShader, "projection");
    uLoc_modelView  = shaderInstanceGetUniformLocation(program.vertexShader, "modelView");
    uLoc_baseColor  = shaderInstanceGetUniformLocation(program.vertexShader, "baseColor");
    uLoc_lightDir   = shaderInstanceGetUniformLocation(program.vertexShader, "lightDir");

    C3D_AttrInfo* attr = C3D_GetAttrInfo();
    AttrInfo_Init(attr);
    AttrInfo_AddLoader(attr, 0, GPU_FLOAT, 3); // position
    AttrInfo_AddLoader(attr, 1, GPU_FLOAT, 3); // normal

    C3D_TexEnv* env = C3D_GetTexEnv(0);
    C3D_TexEnvInit(env);
    C3D_TexEnvSrc(env, C3D_Both, GPU_PRIMARY_COLOR, 0, 0);
    C3D_TexEnvFunc(env, C3D_Both, GPU_REPLACE);

    C3D_CullFace(GPU_CULL_BACK_CCW);

    Mtx_PerspTilt(&projection, C3D_AngleFromDegrees(60.0f), C3D_AspectRatioTop, 0.1f, 200.0f, false);

    build_sphere(&sphere);
    build_disc(&floor_disc);
}

static void draw_mesh(const Mesh* m, const C3D_Mtx* view, const C3D_Mtx* model,
                      float r, float g, float b) {
    C3D_Mtx mv;
    Mtx_Multiply(&mv, view, model);
    C3D_FVUnifMtx4x4(GPU_VERTEX_SHADER, uLoc_modelView, &mv);
    C3D_FVUnifSet(GPU_VERTEX_SHADER, uLoc_baseColor, r, g, b, 1.0f);

    C3D_BufInfo* buf = C3D_GetBufInfo();
    BufInfo_Init(buf);
    BufInfo_Add(buf, m->vbo, sizeof(Vertex), 2, 0x10);
    C3D_DrawElements(GPU_TRIANGLES, m->index_count, C3D_UNSIGNED_SHORT, m->ibo);
}

static void draw_sphere_at(const C3D_Mtx* view, float x, float y, float z, float radius,
                           float r, float g, float b) {
    C3D_Mtx model;
    Mtx_Identity(&model);
    Mtx_Translate(&model, x, y, z, true);
    Mtx_Scale(&model, radius, radius, radius);
    draw_mesh(&sphere, view, &model, r, g, b);
}

// Stand-in character: a body sphere, a head sphere and a nose marking the
// facing direction. Deliberately generic; real models come from the pack.
static void draw_standin(const C3D_Mtx* view, const Actor* a, float r, float g, float b) {
    draw_sphere_at(view, a->x, 0.55f, a->z, 0.55f, r, g, b);
    draw_sphere_at(view, a->x, 1.35f, a->z, 0.4f, r, g, b);
    float nx = sinf(a->facing) * 0.4f, nz = -cosf(a->facing) * 0.4f;
    draw_sphere_at(view, a->x + nx, 1.35f, a->z + nz, 0.12f, 0.15f, 0.15f, 0.15f);
}

void render_frame(const ChaseState* s) {
    C3D_RenderTargetClear(target, C3D_CLEAR_ALL, CLEAR_COLOR, 0);
    C3D_FrameDrawOn(target);

    // Follow camera behind and above the player.
    C3D_Mtx view;
    C3D_FVec eye = FVec3_New(s->player.x, 7.0f, s->player.z + 10.0f);
    C3D_FVec at  = FVec3_New(s->player.x, 1.0f, s->player.z);
    Mtx_LookAt(&view, eye, at, FVec3_New(0.0f, 1.0f, 0.0f), false);

    C3D_FVec light = FVec3_Normalize(FVec3_New(0.4f, 1.0f, 0.3f));
    C3D_FVec lv = Mtx_MultiplyFVec3(&view, light);
    C3D_FVUnifSet(GPU_VERTEX_SHADER, uLoc_lightDir, lv.x, lv.y, lv.z, 0.0f);
    C3D_FVUnifMtx4x4(GPU_VERTEX_SHADER, uLoc_projection, &projection);

    // Floor
    C3D_Mtx model;
    Mtx_Identity(&model);
    Mtx_Scale(&model, ARENA_RADIUS, 1.0f, ARENA_RADIUS);
    draw_mesh(&floor_disc, &view, &model, 0.55f, 0.72f, 0.42f);

    // Boundary posts
    for (int i = 0; i < 24; i++) {
        float th = 2.0f * M_PI * i / 24;
        draw_sphere_at(&view, cosf(th) * ARENA_RADIUS, 0.3f, sinf(th) * ARENA_RADIUS, 0.3f,
                       0.62f, 0.5f, 0.36f);
    }

    draw_standin(&view, &s->player, 0.92f, 0.45f, 0.30f); // coral
    draw_standin(&view, &s->runner, 0.36f, 0.70f, 0.62f); // sea green
}

void render_exit(void) {
    linearFree(sphere.vbo); linearFree(sphere.ibo);
    linearFree(floor_disc.vbo); linearFree(floor_disc.ibo);
    shaderProgramFree(&program);
    DVLB_Free(vshader_dvlb);
    C3D_RenderTargetDelete(target);
}
