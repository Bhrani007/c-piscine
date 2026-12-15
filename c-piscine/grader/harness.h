/*
** harness.h — test helpers used by every function exercise.
** The student never sees this file; it is linked with their code at grading time.
*/
#ifndef PISCINE_HARNESS_H
#define PISCINE_HARNESS_H

#define _GNU_SOURCE
#include <stdio.h>
#include <stddef.h>
#include <stdint.h>
#include <stdbool.h>
#include <stdlib.h>
#include <string.h>
#include <stdarg.h>
#include <unistd.h>
#include <fcntl.h>
#include <limits.h>
#include <time.h>

/* ---------- formatting ---------- */

/* printf-like formatting into one of 16 rotating static buffers */
static const char *F(const char *fmt, ...)
{
	static char bufs[16][4096];
	static int i = 0;
	char *b = bufs[i++ & 15];
	va_list ap;
	va_start(ap, fmt);
	vsnprintf(b, 4096, fmt, ap);
	va_end(ap);
	return b;
}

/* quote a string the way C source would show it: "a\tb\n" */
static const char *Q(const char *s)
{
	static char bufs[16][8192];
	static int i = 0;
	char *b = bufs[i++ & 15];
	size_t n = 0;
	if (!s)
		return "NULL";
	b[n++] = '"';
	for (; *s && n < 8180; s++)
	{
		unsigned char c = (unsigned char)*s;
		if (c == '\n') { b[n++] = '\\'; b[n++] = 'n'; }
		else if (c == '\t') { b[n++] = '\\'; b[n++] = 't'; }
		else if (c == '"') { b[n++] = '\\'; b[n++] = '"'; }
		else if (c == '\\') { b[n++] = '\\'; b[n++] = '\\'; }
		else if (c < 32 || c > 126) n += sprintf(b + n, "\\x%02x", c);
		else b[n++] = c;
	}
	b[n++] = '"';
	b[n] = 0;
	return b;
}

/* ---------- failing ---------- */

static void piscine_fail(const char *call, const char *got, const char *exp)
{
	fflush(stdout);
	fprintf(stderr, "%s\n", call);
	if (got)
		fprintf(stderr, "  got:      %s\n", got);
	if (exp)
		fprintf(stderr, "  expected: %s\n", exp);
	exit(1);
}

#define FAIL(...) piscine_fail(F(__VA_ARGS__), NULL, NULL)

/* ---------- comparisons ---------- */

#define CHECK_INT(call, got, exp) do { \
	long long g__ = (long long)(got), e__ = (long long)(exp); \
	if (g__ != e__) piscine_fail((call), F("%lld", g__), F("%lld", e__)); \
} while (0)

#define CHECK_UINT(call, got, exp) do { \
	unsigned long long g__ = (unsigned long long)(got), e__ = (unsigned long long)(exp); \
	if (g__ != e__) piscine_fail((call), F("%llu", g__), F("%llu", e__)); \
} while (0)

#define CHECK_DBL(call, got, exp) do { \
	double g__ = (double)(got), e__ = (double)(exp); \
	double d__ = g__ - e__; if (d__ < 0) d__ = -d__; \
	if (d__ > 1e-6) piscine_fail((call), F("%.6f", g__), F("%.6f", e__)); \
} while (0)

/* both NULL → equal ; one NULL → different */
static void CHECK_STR(const char *call, const char *got, const char *exp)
{
	if (got == exp)
		return;
	if (!got || !exp || strcmp(got, exp) != 0)
		piscine_fail(call, Q(got), Q(exp));
}

/* compares sign only (for strcmp-like functions) */
static int sgn(long long x) { return (x > 0) - (x < 0); }
#define CHECK_SIGN(call, got, exp) CHECK_INT(call, sgn(got), sgn(exp))

static const char *show_ints(const int *t, int n)
{
	static char bufs[4][8192];
	static int k = 0;
	char *b = bufs[k++ & 3];
	int len = sprintf(b, "{");
	for (int i = 0; i < n && len < 8100; i++)
		len += sprintf(b + len, "%s%d", i ? ", " : "", t[i]);
	sprintf(b + len, "}");
	return b;
}

static void CHECK_INTS(const char *call, const int *got, const int *exp, int n)
{
	if (memcmp(got, exp, sizeof(int) * (size_t)n) != 0)
		piscine_fail(call, show_ints(got, n), show_ints(exp, n));
}

/* ---------- capturing what a function writes on stdout (fd 1) ---------- */

static int cap_saved = -1;
static int cap_fd = -1;

static void cap_begin(void)
{
	char tmpl[] = "./capXXXXXX";
	fflush(stdout);
	cap_fd = mkstemp(tmpl);
	unlink(tmpl);
	cap_saved = dup(1);
	dup2(cap_fd, 1);
}

static char *cap_end(void)
{
	off_t n;
	char *b;
	fflush(stdout);
	dup2(cap_saved, 1);
	close(cap_saved);
	n = lseek(cap_fd, 0, SEEK_END);
	lseek(cap_fd, 0, SEEK_SET);
	b = malloc((size_t)n + 1);
	if (n > 0 && read(cap_fd, b, (size_t)n) != n)
		n = 0;
	b[n] = 0;
	close(cap_fd);
	return b;
}

/* CAPTURE(out, ft_putnbr(42));  → out is a malloc'd string of what was written */
#define CAPTURE(var, stmt) do { cap_begin(); stmt; var = cap_end(); } while (0)

/* run student and reference statements, compare what they print */
#define CHECK_OUT(call, student_stmt, ref_stmt) do { \
	char *g__, *e__; \
	CAPTURE(g__, student_stmt); \
	CAPTURE(e__, ref_stmt); \
	CHECK_STR((call), g__, e__); \
	free(g__); free(e__); \
} while (0)

/* ---------- randomness ---------- */

static int rnd(int lo, int hi) /* inclusive */
{
	return lo + (int)(rand() % ((unsigned)(hi - lo) + 1u));
}

/* fill buf with len random chars taken from set, NUL-terminated */
static char *rnd_str(char *buf, int len, const char *set)
{
	int n = (int)strlen(set);
	for (int i = 0; i < len; i++)
		buf[i] = set[rand() % n];
	buf[len] = 0;
	return buf;
}

#define LOWER "abcdefghijklmnopqrstuvwxyz"
#define UPPER "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
#define DIGITS "0123456789"
#define ALNUM LOWER UPPER DIGITS
#define PRINTABLE ALNUM " !\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~"

void piscine_tests(void);

int main(void)
{
	srand((unsigned)time(NULL) ^ (unsigned)getpid());
	setvbuf(stdout, NULL, _IONBF, 0);
	piscine_tests();
	return 0;
}

#endif
