// Reader for asset packs written by tools/converter/pwconv.py.
// A pack is built on the player's own PC from their own disc and copied to
// the SD card. The repository never contains a pack.
//
// Layout (little-endian):
//   char magic[4] = "PWPK"; u32 version; u32 count;
//   count x { char name[56]; u32 offset; u32 size; }
//   file data
#pragma once
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>

#define PACK_VERSION 1
#define PACK_NAME_LEN 56

typedef struct {
    char name[PACK_NAME_LEN];
    uint32_t offset;
    uint32_t size;
} PackEntry;

typedef struct {
    FILE* f;
    uint32_t count;
    PackEntry* entries;
} Pack;

bool pack_open(Pack* p, const char* path);
const PackEntry* pack_find(const Pack* p, const char* name);
void* pack_read(const Pack* p, const char* name, uint32_t* out_size);
void pack_close(Pack* p);
