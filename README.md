# C Piscine: learn modern C (C23) the 01-edu / Reboot01 way

## Running it

From the repository root:

```bash
cd c-piscine && node server.js
```

Then open http://localhost:4242

Requirements: Node.js (no packages), gcc 14 or newer (for C23), and binutils (`nm`). The whole site runs on your machine, and your progress is saved in the browser. You can export, import and reset it from the ☰ menu.

---

## 1. How the 01-edu / Reboot01 piscine works

**The idea:** a few intense selection weeks, with no teacher and no lectures. Students learn from the subjects and from each other (peer learning), and grading is automatic and strict.

| Part | How it works |
|---|---|
| **Quest** | A daily set of exercises on one topic. Every exercise has a subject in the same format: Instructions, then Expected function, then Usage, then the output shown with `cat -e` |
| **Checkpoint** | A timed exam split into levels. Each level gives you a **random** exercise from a pool. You can't move to the next level until you pass the current one, and higher levels are worth more |
| **Raid** | A group project. **Not included** |
| **Grader** | Pass or fail only. Any warning counts as an error, any forbidden function gets the solution rejected, and the output must match character for character |

**Level weights:** level k is worth k divided by the sum of 1..L. The site uses the same formula.

**What we took from 01-edu:** the gameplay itself: the map, the quests, checkpoints with levels, the subject format and the strict grader. The Architecture branch was left out entirely.

**What we didn't take:** the exam question bank is now **C-specific** (details in section 3). The questions carried over from the Rust piscine (blood_types, office_worker, lunch_queue, scytale, matrix_*…) were removed. Only general, classic questions such as union, inter, rpn and nextprime remain.

## 2. K&R, updated to C23

The main reference for the new content is *The C Programming Language* (Kernighan & Ritchie, 2nd edition, 1988). It is an excellent book, but it is almost 40 years old, so we took its ideas and **updated them**:

| In the book (1988) | In the piscine (C23) |
|---|---|
| `char line[MAXLINE]` silently truncates long lines | `getline()` grows the buffer itself |
| `itoa(n, s)` with no buffer size | `itob(n, buf, size, base)`, in the spirit of `snprintf` |
| `int` for lengths and `0`/`1` for true/false | `size_t`, `bool` and `const` in every signature |
| `int (*cmp)()` with no prototype | `int (*cmp)(const void *, const void *)`, because in C23 `()` means no arguments |
| `unsigned` for bits | `uint8_t` and `uint32_t`, with an explanation of the UB of shifting by the type's width or more |
| `/* */` comments only | `strip_comments` also handles `//` (C99) |
| `dcl` accepts `int f()()` | `dcl` rejects declarations that are not valid C |
| ASCII only | `utf8_encode` and `utf8_len` (an Arabic letter is 2 bytes) |
| No overflow detection | `checked_mul` without UB, with a mention of `<stdckdint.h>` |
| — | `<stdbit.h>`, `0b1010`, `1'000'000`, `nullptr` and `= {}` (C23) |

**Grader:** `gcc -std=gnu23 -Wall -Wextra -Werror`.

**Signatures:** every quest function now uses the real standard library signature:
- `size_t ft_strlen(const char *)`
- `char *ft_strcpy(char *, const char *)`
- `bool ft_is_prime(int)`
- `void *ft_memcpy(void *, const void *, size_t)`
- `uint8_t reverse_bits(uint8_t)`

**Lessons:** every lesson has a **"Modern C"** section. We also added topics from the book that were missing:
- stdin, EOF and filters
- `static`
- `stdarg`
- `union` and bit-fields
- `qsort` and `bsearch`
- reading declarations
- hash tables

## 3. Curriculum

### Quests: 12 quests, 107 exercises

| # | Topic | Example exercises |
|---|---|---|
| 01 | Hello, write + the history of C | ft_putchar, ft_print_comb, ft_putnbr |
| 02 | Pointers, `size_t`, `const` | ft_swap, ft_ultimate_ft, ft_strlen |
| 03 | Strings I, safe strings | ft_strcpy, ft_strcapitalize, ft_strlcpy |
| — | **Checkpoint 01** | 5 levels, 120 minutes |
| 04 | Strings II, `strtol` | ft_strstr, ft_atoi, ft_putnbr_base |
| 05 | Math & recursion, overflow, `static` | ft_fibonacci, ft_sqrt, ft_atoi_base |
| 06 | Programs, argc/argv, **stdin and filters** | rev_params, rot_13, do_op |
| — | **Checkpoint 02** | 6 levels, 150 minutes |
| 07 | Memory, `getline`, `realloc` | ft_strdup, ft_split, ft_calloc |
| 08 | Structs, initializers, `union`, bit-fields | ft_point_new, ft_sort_by_age |
| 09 | Linked lists | ft_list_push_back, ft_list_remove_if |
| — | **Checkpoint 03** | 7 levels, 180 minutes |
| 10 | Function pointers, `qsort`, **stdarg** | ft_map, ft_advanced_sort_string_tab |
| 11 | Bits, `stdint`, `stdbit.h`, endianness | reverse_bits, ft_memmove |
| 12 | Trees, reading declarations, hash tables | btree_insert_data, ft_merge_sort |
| — | **Checkpoint Final** | 9 levels, 240 minutes |

### Exam question bank: 64 questions

| File | Contents |
|---|---|
| `x1-exam`, `x2-exam`, `x3-exam` | 21 classic questions: only_z, union, inter, wdmatch, is_anagram, rpn, nextprime, to_roman, edit_distance… |
| `x4-filters` | **14 Unix programs** that read stdin: squash_blanks, word_per_line, mini_wc, char_histogram, detab, trim_lines, rev_lines, longest_line, tail, strip_comments, sort_lines (`-n -r -f`), word_freq, hexdump |
| `x5-bits` | **24 questions** on bits, numbers and text: getbits, setbits, invert_bits, rightrot, bit_width, bit_ceil, bswap32, rgb565, float_bits, htoi, parse_c_int (C23 formats), itob, ft_atof, checked_mul, day_of_year, escape, expand, utf8_encode, utf8_len, base64_encode… |
| `x6-generic` | **6 big questions**: ft_bsearch, ft_qsort (generic with `void *`), mini_printf (stdarg), vec (dynamic array), hash_table, dcl |

**The final checkpoint:**

| Level | Questions |
|---|---|
| L1 | rgb565 / bswap32 / strend / bit_width |
| L2 | getbits / rightrot / squeeze / mini_wc |
| L3 | setbits / invert_bits / bit_ceil / float_bits / trim_lines |
| L4 | htoi / itob / ft_atof / checked_mul / day_of_year |
| L5 | escape / expand / utf8_encode / base64_encode / hexdump |
| L6 | utf8_len / ft_bsearch / tail / vec |
| L7 | ft_qsort / sort_lines / word_freq / strip_comments |
| L8 | mini_printf / hash_table / parse_c_int |
| L9 | dcl |

Each checkpoint only uses topics taught before it:
- stdin from quest 06 on.
- malloc and getline from quest 07 on.
- bits from quest 11 on.

## 4. The grader

| Step | Details |
|---|---|
| Compilation | `gcc -std=gnu23 -Wall -Wextra -Werror` |
| **Allowed functions** | Checked with `nm -u`. gcc's automatic rewrite of `printf` into `puts`/`putchar` is accepted, as are the `stdin` and `stdout` symbols |
| **Safety** | AddressSanitizer and UBSan catch any crash, overflow or undefined behavior. Memory exercises are also checked for leaks |
| **Function exercises** | Tested against the reference solution with fixed and random cases. Some exercises also measure performance: `ft_bsearch` counts comparisons, and `ft_qsort` is tested on large sorted or all-equal arrays |
| **Programs** | Their output is compared with the reference program for every set of arguments and **stdin** |

**Checks:**
- `node grader/verify.js` runs every reference solution against its tests: **171/171 ✓**.
- Every Usage example in the subjects (139 examples) compiles as C23 with `-Werror`, and its output matches what the subject shows.

## 5. The site

- **Map:** the same look as the 01 map.
- **Exercise page:**
  - A C editor.
  - A `main.c` file for your own experiments.
  - An arguments field, and a **stdin** field for programs that read input.
  - Run and Submit buttons.
  - A hint for each kind of error.
  - Once you pass, you can view a reference solution.
- **Exam:** a timer, a random question per level, a score, an attempt history, and a **Training** mode.

## 6. Adding content

Paths below are relative to the `c-piscine/` folder. Each quest is a single file, `content/qNN.piscine`, made of these sections:

```
@@QUEST q13
@@LESSON          ← the lesson (Markdown)
@@FILE x.h        ← a header given to the student (optional)
@@EXERCISE name   ← type / allowed / proto / header / leaks
@@SUBJECT         ← the exercise text
@@SOLUTION        ← the reference solution
@@TEST            ← C tests, or JSON lines for programs: ["arg"] or {"args": [], "stdin": "..."}
```

Exams are defined in `content/checkpoints.json`. The site reloads content automatically when you edit the files. After any change, run `node grader/verify.js`.

## Sources

- B. W. Kernighan & D. M. Ritchie, *The C Programming Language*, 2nd ed., 1988
- ISO/IEC 9899:2024 (C23)
- https://github.com/01-edu/public
- https://reboot01.com
- https://www.zawya.com/en/press-release/companies-news/reboot01-a-new-world-class-coding-institute-comes-to-bahrain-hyli2ss5
- https://startupbahrain.com/news/breaking-barriers-how-reboot01-is-cultivating-bahrains-next-gen-developers
