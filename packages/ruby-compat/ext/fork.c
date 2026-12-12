/*
 * fork(2) for a running Node process, called through node:ffi by
 * lib/fork-adapter.ts.
 *
 * V8 maps its heap MADV_DONTFORK, so a plain fork(2) leaves the child without
 * the pages its JS lives on. Each such mapping is marked MADV_DOFORK first. No
 * JS may run between that scan and the fork, since an allocation can map a new
 * DONTFORK page, which is why this is C rather than three FFI calls.
 *
 * Only the calling thread exists in the child. A lock another thread holds at
 * the fork stays held there forever, so the fork waits for the others to sleep.
 */
#define _GNU_SOURCE
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/syscall.h>
#include <unistd.h>

static int others_asleep(void) {
  DIR *tasks = opendir("/proc/self/task");
  if (!tasks) return 1;
  int self = syscall(SYS_gettid), asleep = 1;
  struct dirent *entry;
  while (asleep && (entry = readdir(tasks))) {
    int tid = atoi(entry->d_name);
    if (tid == 0 || tid == self) continue;
    char path[64], stat[256];
    snprintf(path, sizeof path, "/proc/self/task/%d/stat", tid);
    int fd = open(path, O_RDONLY | O_CLOEXEC);
    if (fd < 0) continue;
    ssize_t n = read(fd, stat, sizeof stat - 1);
    close(fd);
    if (n <= 0) continue;
    stat[n] = 0;
    char *comm_end = strrchr(stat, ')');
    if (comm_end && comm_end[1] && comm_end[2] != 'S') asleep = 0;
  }
  closedir(tasks);
  return asleep;
}

static int inherit_heap(void) {
  FILE *smaps = fopen("/proc/self/smaps", "re");
  if (!smaps) return -1;
  char *line = NULL;
  size_t size = 0;
  unsigned long start = 0, end = 0;
  while (getline(&line, &size, smaps) > 0) {
    unsigned long s, e;
    if (!strncmp(line, "VmFlags:", 8)) {
      if (strstr(line, " dc")) madvise((void *)start, end - start, MADV_DOFORK);
    } else if (sscanf(line, "%lx-%lx ", &s, &e) == 2) {
      start = s;
      end = e;
    }
  }
  free(line);
  fclose(smaps);
  return 0;
}

/* The child's pid, 0 in the child, or -errno. */
int ruby_compat_fork(void) {
  if (inherit_heap() < 0) return -errno;
  for (int i = 0; i < 100000 && !others_asleep(); i++) sched_yield();
  int pid = fork();
  return pid < 0 ? -errno : pid;
}
