#include "pack.h"
#include <stdlib.h>
#include <string.h>

bool pack_open(Pack* p, const char* path) {
    memset(p, 0, sizeof(*p));
    p->f = fopen(path, "rb");
    if (!p->f) return false;

    char magic[4];
    uint32_t version = 0, count = 0;
    if (fread(magic, 1, 4, p->f) != 4 || memcmp(magic, "PWPK", 4) != 0 ||
        fread(&version, 4, 1, p->f) != 1 || version != PACK_VERSION ||
        fread(&count, 4, 1, p->f) != 1 || count > 65536) {
        pack_close(p);
        return false;
    }
    p->entries = calloc(count, sizeof(PackEntry));
    if (!p->entries || fread(p->entries, sizeof(PackEntry), count, p->f) != count) {
        pack_close(p);
        return false;
    }
    for (uint32_t i = 0; i < count; i++) p->entries[i].name[PACK_NAME_LEN - 1] = '\0';
    p->count = count;
    return true;
}

const PackEntry* pack_find(const Pack* p, const char* name) {
    for (uint32_t i = 0; i < p->count; i++)
        if (strcmp(p->entries[i].name, name) == 0) return &p->entries[i];
    return NULL;
}

void* pack_read(const Pack* p, const char* name, uint32_t* out_size) {
    const PackEntry* e = pack_find(p, name);
    if (!e || !p->f) return NULL;
    void* buf = malloc(e->size ? e->size : 1);
    if (!buf) return NULL;
    if (fseek(p->f, e->offset, SEEK_SET) != 0 || fread(buf, 1, e->size, p->f) != e->size) {
        free(buf);
        return NULL;
    }
    if (out_size) *out_size = e->size;
    return buf;
}

void pack_close(Pack* p) {
    if (p->f) fclose(p->f);
    free(p->entries);
    memset(p, 0, sizeof(*p));
}
