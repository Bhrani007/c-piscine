# C Piscine: بسين لتعلم لغة C الحديثة (C23) على طريقة 01-edu و Reboot01

## التشغيل

```bash
cd ~/c-piscine && node server.js
```

بعدها افتح http://localhost:4242

المتطلبات: Node.js (بدون مكتبات)، و gcc 14 أو أحدث (عشان C23)، و binutils (`nm`). الموقع يشتغل كله على جهازك، والتقدم ينحفظ في المتصفح. تقدر تصدّره وتستورده وتصفّره من قائمة ☰.

---

## 1. تحليل بسين 01-edu و Reboot01

**الفكرة:** أسابيع اختيار مكثفة، بدون مدرّس وبدون محاضرات. الطالب يتعلم من المواضيع (subjects) ومن زملائه (peer learning)، والتصحيح آلي وصارم.

| العنصر | كيف يشتغل |
|---|---|
| **Quest** | مجموعة تمارين يومية حول موضوع واحد. كل تمرين subject بنفس الصيغة: Instructions ثم Expected function ثم Usage ثم المخرجات مع `cat -e` |
| **Checkpoint** | امتحان بوقت محدد ومقسّم لمستويات (levels). كل مستوى يعطيك تمريناً **عشوائياً** من مجموعة (pool). ما تقدر تنتقل للمستوى اللي بعده قبل ما تحل الحالي، والمستويات العالية وزنها أكبر |
| **Raid** | مشروع جماعي. **ما سويناه، بطلبك** |
| **المصحح** | يقبل أو يرفض فقط. أي warning يعتبر خطأ، وأي دالة غير مسموحة يُرفض بسببها الحل، والمخرجات لازم تطابق حرفاً بحرف |

**نسب المستويات:** وزن المستوى k هو k مقسوماً على مجموع 1..L، وهذا نفس الحساب اللي يستخدمه الموقع.

**وش أخذنا من 01-edu:** طريقة اللعب نفسها: الخريطة، والكويستات، والـ checkpoints بالمستويات، وصيغة المواضيع، والمصحح الصارم. فرع Architecture تجنبناه كاملاً.

**وش ما أخذنا:** بنك أسئلة الامتحانات صار **خاص بلغة C** (التفاصيل في القسم 3). الأسئلة اللي كانت منقولة من بسين Rust (blood_types، office_worker، lunch_queue، scytale، matrix_*…) انشالت، وما بقى إلا أسئلة عامة كلاسيكية مثل union و inter و rpn و nextprime.

## 2. كتاب K&R والتحديث لـ C23

المرجع الأساسي للمحتوى الجديد: *The C Programming Language* (Kernighan & Ritchie، الطبعة الثانية 1988). الكتاب ممتاز، بس عمره قريب 40 سنة، فأخذنا أفكاره و**حدّثناها**:

| في الكتاب (1988) | في البسين (C23) |
|---|---|
| `char line[MAXLINE]` يقص الأسطر الطويلة بصمت | `getline()` تكبّر الـ buffer بنفسها |
| `itoa(n, s)` بدون حجم الـ buffer | `itob(n, buf, size, base)` بنفس فكرة `snprintf` |
| `int` للأطوال و `0`/`1` للصح والغلط | `size_t` و `bool` و `const` في كل التوقيعات |
| `int (*cmp)()` بدون prototype | `int (*cmp)(const void *, const void *)`، لأن `()` في C23 صارت تعني ولا argument |
| `unsigned` للبِتّات | `uint8_t` و `uint32_t`، مع شرح الـ UB في الـ shift بحجم النوع أو أكثر |
| تعليقات `/* */` بس | `strip_comments` يتعامل مع `//` (C99) بعد |
| برنامج `dcl` يقبل `int f()()` | `dcl` يرفض التعريفات اللي ما تصح في C |
| ASCII بس | `utf8_encode` و `utf8_len` (العربي حرفين بايت) |
| ما فيه كشف للـ overflow | `checked_mul` بدون UB، مع ذكر `<stdckdint.h>` |
| — | `<stdbit.h>`، و `0b1010`، و `1'000'000`، و `nullptr`، و `= {}` (C23) |

**المصحح:** `gcc -std=gnu23 -Wall -Wextra -Werror`.

**التوقيعات:** كل دوال الكويستات صارت بتوقيعات المكتبة القياسية الحقيقية:
- `size_t ft_strlen(const char *)`
- `char *ft_strcpy(char *, const char *)`
- `bool ft_is_prime(int)`
- `void *ft_memcpy(void *, const void *, size_t)`
- `uint8_t reverse_bits(uint8_t)`

**الدروس:** كل درس فيه قسم **"C الحديثة"**. وأضفنا مواضيع من الكتاب كانت ناقصة:
- stdin و EOF والـ filters
- `static`
- `stdarg`
- `union` و bit-fields
- `qsort` و `bsearch`
- قراءة الـ declarations
- hash tables

## 3. المنهج

### الكويستات: 12 كويست، 107 تمارين

| # | الموضوع | أمثلة على التمارين |
|---|---|---|
| 01 | Hello, write + تاريخ C | ft_putchar, ft_print_comb, ft_putnbr |
| 02 | Pointers, `size_t`, `const` | ft_swap, ft_ultimate_ft, ft_strlen |
| 03 | Strings I، النصوص بأمان | ft_strcpy, ft_strcapitalize, ft_strlcpy |
| — | **Checkpoint 01** | 5 مستويات، 120 دقيقة |
| 04 | Strings II، `strtol` | ft_strstr, ft_atoi, ft_putnbr_base |
| 05 | Math & recursion، overflow، `static` | ft_fibonacci, ft_sqrt, ft_atoi_base |
| 06 | Programs، argc/argv، **stdin و filters** | rev_params, rot_13, do_op |
| — | **Checkpoint 02** | 6 مستويات، 150 دقيقة |
| 07 | Memory، `getline`، `realloc` | ft_strdup, ft_split, ft_calloc |
| 08 | Structs، initializers، `union`، bit-fields | ft_point_new, ft_sort_by_age |
| 09 | Linked lists | ft_list_push_back, ft_list_remove_if |
| — | **Checkpoint 03** | 7 مستويات، 180 دقيقة |
| 10 | Function pointers، `qsort`، **stdarg** | ft_map, ft_advanced_sort_string_tab |
| 11 | Bits، `stdint`، `stdbit.h`، endianness | reverse_bits, ft_memmove |
| 12 | Trees، قراءة الـ declarations، hash tables | btree_insert_data, ft_merge_sort |
| — | **Checkpoint Final** | 9 مستويات، 240 دقيقة |

### بنك أسئلة الامتحانات: 64 سؤالاً

| الملف | المحتوى |
|---|---|
| `x1-exam` و `x2-exam` و `x3-exam` | 21 سؤالاً كلاسيكياً: only_z، union، inter، wdmatch، is_anagram، rpn، nextprime، to_roman، edit_distance… |
| `x4-filters` | **14 برنامج Unix** تقرأ من stdin: squash_blanks، word_per_line، mini_wc، char_histogram، detab، trim_lines، rev_lines، longest_line، tail، strip_comments، sort_lines (`-n -r -f`)، word_freq، hexdump |
| `x5-bits` | **24 سؤالاً** عن البِتّات والأرقام والنصوص: getbits، setbits، invert_bits، rightrot، bit_width، bit_ceil، bswap32، rgb565، float_bits، htoi، parse_c_int (صيغ C23)، itob، ft_atof، checked_mul، day_of_year، escape، expand، utf8_encode، utf8_len، base64_encode… |
| `x6-generic` | **6 أسئلة كبيرة**: ft_bsearch، ft_qsort (generic بـ `void *`)، mini_printf (stdarg)، vec (مصفوفة ديناميكية)، hash_table، dcl |

**الـ Checkpoint النهائي:**

| المستوى | الأسئلة |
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

كل checkpoint يستخدم المواضيع اللي انشرحت قبله بس:
- stdin من بعد الكويست 06.
- malloc و getline من بعد الكويست 07.
- البِتّات من بعد الكويست 11.

## 4. المصحح

| الخطوة | التفاصيل |
|---|---|
| الكومبايل | `gcc -std=gnu23 -Wall -Wextra -Werror` |
| **الدوال المسموحة** | تُفحص بـ `nm -u`. يُقبل تحويل gcc التلقائي من `printf` إلى `puts`/`putchar`، وتُقبل رموز `stdin` و `stdout` |
| **الأمان** | AddressSanitizer و UBSan يكشفان أي crash أو overflow أو undefined behavior. وفيه فحص للتسريبات (leaks) في تمارين الذاكرة |
| **تمارين الدوال** | تُختبر مقابل الحل المرجعي بحالات ثابتة وحالات عشوائية. بعض التمارين تحسب الأداء بعد: `ft_bsearch` يحسب عدد المقارنات، و `ft_qsort` يُختبر على مصفوفات كبيرة مرتبة أو متساوية |
| **البرامج** | مخرجاتها تُقارن مع البرنامج المرجعي لكل مجموعة arguments و **stdin** |

**الفحوصات:**
- `node grader/verify.js` يمرّر كل الحلول المرجعية على اختباراتها: **171/171 ✓**.
- كل أمثلة Usage في المواضيع (139 مثال) تتكومبايل بـ C23 و `-Werror`، ومخرجاتها تطابق المكتوب في الموضوع.

## 5. الموقع

- **الخريطة:** نفس شكل خريطة 01.
- **صفحة التمرين:**
  - محرر C.
  - ملف `main.c` لتجربتك الخاصة.
  - خانة arguments، وخانة **stdin** للبرامج اللي تقرأ من المدخل.
  - زر Run وزر Submit.
  - تلميحات عربية لكل نوع خطأ.
  - بعد ما تنجح تقدر تشوف حلاً مرجعياً.
- **الامتحان:** فيه عدّاد وقت، وسؤال عشوائي لكل مستوى، ونسبة، وسجل للمحاولات، ووضع **Training**.

## 6. إضافة محتوى

كل كويست ملف واحد في `content/qNN.piscine`، ويتكون من هذه الأقسام:

```
@@QUEST q13
@@LESSON          ← الدرس (Markdown)
@@FILE x.h        ← header يُعطى للطالب (اختياري)
@@EXERCISE name   ← type / allowed / proto / header / leaks
@@SUBJECT         ← نص التمرين
@@SOLUTION        ← الحل المرجعي
@@TEST            ← اختبارات C، أو سطور JSON للبرامج: ["arg"] أو {"args": [], "stdin": "..."}
```

الامتحانات معرّفة في `content/checkpoints.json`. الموقع يعيد تحميل المحتوى تلقائياً لما تعدّل الملفات. بعد أي تعديل شغّل `node grader/verify.js`.

## المصادر

- B. W. Kernighan & D. M. Ritchie, *The C Programming Language*, 2nd ed., 1988
- ISO/IEC 9899:2024 (C23)
- https://github.com/01-edu/public
- https://reboot01.com
- https://www.zawya.com/en/press-release/companies-news/reboot01-a-new-world-class-coding-institute-comes-to-bahrain-hyli2ss5
- https://startupbahrain.com/news/breaking-barriers-how-reboot01-is-cultivating-bahrains-next-gen-developers
