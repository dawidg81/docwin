# Introduction

Welcome to the **DocView** demo. This page lives in `docs/introduction.md`.

Browse the [Actions](actions/) folder, or jump straight to [chat](actions/chat.md).

## What you are looking at

Every file here is plain Markdown. The viewer:

- builds the file tree from the files it finds,
- prettifies names (`01-getting_started.md` becomes "Getting started"),
- renders the Markdown in the browser,
- builds a table of contents from the headings.

## Code

```c
#include <stdio.h>

int main(void) {
    printf("hello, docs\n");   /* highlighted */
    return 0;
}
```

| Option | Default |
|--------|---------|
| `scan` | `true`  |
| `toc`  | `true`  |
