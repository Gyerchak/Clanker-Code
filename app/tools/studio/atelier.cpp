#include <algorithm>
#include <array>
#include <cairo.h>
#include <cmath>
#include <cstdlib>
#include <iostream>
#include <numbers>
#include <stdexcept>
#include <vector>

// Draw at 320 by 180 design units. The five inks come directly from the
// selected study.
using namespace std;
constexpr double tau = numbers::pi * 2;
enum Ink { black, shadow, local, light, accent };
struct Point {
  double x, y;
  constexpr Point(double x, double y) : x(x), y(y) {}
};
struct Canvas {
  cairo_t *cr;
  array<unsigned long, 5> colors;
  double t;
  void ink(Ink c, double opacity = 1) {
    auto x = colors[c];
    cairo_set_source_rgba(cr, (x >> 16) / 255., ((x >> 8) & 255) / 255.,
                          (x & 255) / 255., opacity);
  }
  void box(Ink c, double x, double y, double w, double h, double a = 1) {
    ink(c, a);
    cairo_rectangle(cr, x, y, w, h);
    cairo_fill(cr);
  }
  void oval(Ink c, double x, double y, double rx, double ry, double a = 1) {
    if (rx <= 0 || ry <= 0)
      return;
    cairo_save(cr);
    cairo_translate(cr, x, y);
    cairo_scale(cr, rx, ry);
    ink(c, a);
    cairo_arc(cr, 0, 0, 1, 0, tau);
    cairo_fill(cr);
    cairo_restore(cr);
  }
  void path(initializer_list<Point> ps) {
    for (auto p : ps)
      cairo_line_to(cr, p.x, p.y);
  }
  void poly(Ink c, initializer_list<Point> ps) {
    ink(c);
    path(ps);
    cairo_close_path(cr);
    cairo_fill(cr);
  }
  void line(Ink c, double w, initializer_list<Point> ps, double a = 1) {
    ink(c, a);
    path(ps);
    cairo_set_line_width(cr, w);
    cairo_stroke(cr);
  }
  void bow(Ink c, double w, Point p, Point q, Point r, Point s) {
    ink(c);
    cairo_move_to(cr, p.x, p.y);
    cairo_curve_to(cr, q.x, q.y, r.x, r.y, s.x, s.y);
    cairo_set_line_width(cr, w);
    cairo_stroke(cr);
  }
  void ring(Ink c, double w, double x, double y, double radius) {
    ink(c);
    cairo_arc(cr, x, y, radius, 0, tau);
    cairo_set_line_width(cr, w);
    cairo_stroke(cr);
  }
  template <class F>
  void place(double x, double y, double scale, double angle, F f) {
    cairo_save(cr);
    cairo_translate(cr, x, y);
    cairo_scale(cr, scale, scale);
    cairo_rotate(cr, angle);
    f();
    cairo_restore(cr);
  }
  void wash(Ink a, Ink b, double x = 0, double y = 180) {
    auto pat = cairo_pattern_create_linear(0, 0, x, y);
    for (int i = 0; i < 2; ++i) {
      auto c = colors[i ? b : a];
      cairo_pattern_add_color_stop_rgb(
          pat, i, (c >> 16) / 255., ((c >> 8) & 255) / 255., (c & 255) / 255.);
    }
    cairo_set_source(cr, pat);
    cairo_paint(cr);
    cairo_pattern_destroy(pat);
  }
  void face(double x, double y, Ink c = light) {
    oval(black, x - 4, y - 4, 17, 21);
    poly(c, {{x - 9, y - 9},
             {x + 12, y - 11},
             {x + 14, y - 4},
             {x + 19, y + 3},
             {x + 14, y + 4},
             {x + 11, y + 15},
             {x + 5, y + 17},
             {x - 8, y + 7}});
    line(black, 2, {{x + 5, y - 3}, {x + 12, y - 4}});
    line(black, 1, {{x + 10, y + 9}, {x + 14, y + 8}});
  }
  void dancer(double x, double y, double scale, Ink c, double lean,
              double arm) {
    place(x, y, scale, 0, [&] {
      double h = lean * 5, s = lean * 14;
      line(c, 7,
           {{-18, 0},
            {-12, 0},
            {-10 + h, -16},
            {h, -31},
            {15, -20},
            {18, 0},
            {24, 0}});
      line(c, 13, {{h, -31}, {s, -56}});
      line(c, 5,
           {{s - 26, -51 + arm},
            {s - 14, -46 + arm * .5},
            {s, -55},
            {s + 13, -57 - arm * .5},
            {s + 23, -63 - arm}});
      oval(c, s, -69, 8, 10);
    });
  }
  void goth(int id) {
    wash(light, local, 320, 160);
    switch (id) {
    case 900: {
      for (int i = 0; i < 10; i++)
        box(black, i * 34, 155 - i * 12, 34, 120);
      line(black, 6, {{0, 121}, {320, 8}});
      double y = 48 + 24 * t;
      poly(black, {{43, 180}, {77, y + 26}, {115, y + 8}, {158, 180}});
      face(108, y);
      for (int i = 0; i < 17; i++)
        poly(black,
             {{89, y}, {44. + i * 5, y - 21 - i % 4 * 7}, {111, y - 14}});
      line(light, 22, {{89, y + 40}, {132, y + 56}, {184, y + 25}});
      line(black, 18, {{89, y + 40}, {132, y + 56}, {184, y + 25}});
      box(accent, 174, y - 3, 26, 34);
      for (int j = 0; j < 4; j++)
        box(black, 177, y + 1 + j * 6, 20, 2);
      break;
    }
    case 901: {
      wash(black, shadow);
      for (int i = 0; i < 13; i++)
        oval(local, 26 * i, 157 - 13 * sin(i), 25, 19, .4);
      poly(local, {{0, 82}, {113, 74}, {150, 158}, {0, 180}});
      for (int i = 0; i < 6; i++)
        line(shadow, 6, {{0, 115. + i * 12}, {104., 86. + i * 10}});
      oval(light, 163, 97, 65, 21);
      for (int j = 0; j < 11; j++)
        line(black, 1, {{82. + j * 4, 72}, {126. + j * 4, 155}});
      for (int j = 0; j < 11; j++)
        oval(j % 2 ? local : accent, 189 + cos(j * 2.4) * j * 3,
             59 + sin(j * 2.4) * j * 2, 15, 12);
      oval(accent, 152 - 26 * t, 65 + 61 * t, 10, 6);
      break;
    }
    case 902: {
      wash(shadow, black);
      box(light, 238, 0, 43, 123);
      box(shadow, 255, 0, 4, 125);
      poly(black, {{11, 180}, {89, 53}, {147, 41}, {257, 180}});
      face(127, 37);
      bow(accent, 2, {75, 72}, {148, 174}, {166, 165}, {179, 75});
      oval(local, 144, 135, 17, 21);
      oval(black, 144, 135, 13, 17);
      oval(accent, 144 + 30 * t, 135, 15 * abs(1 - 2 * t) + 1, 19);
      box(light, 142 + 33 * t, 123, 3, 17);
      break;
    }
    case 903: {
      wash(black, shadow);
      for (int x = 0; x < 330; x += 43)
        box(local, x, 0, 4, 180);
      dancer(148, 164, 1.48, light, t * 2 - 1, 12);
      dancer(148, 162, 1.42, black, t * 2 - 1, 12);
      for (int j = 0; j < 7; j++)
        bow(accent, 3, {126 + 40 * t, 53}, {30. + j * 32, 1. + j * 2},
            {228 - 154 * t, 5. + j * 4}, {281 - 199 * t - 7 * j, 79. + j * 8});
      break;
    }
    case 904: {
      for (int j = 0; j < 8; j++)
        oval(local, 37 + j * 35, 70, 26, 25);
      box(local, 21, 68, 277, 66);
      line(black, 4, {{26, 90}, {267, 90}, {289, 104}});
      double x = 133 + t * 104;
      oval(accent, x, 93, 15, 8);
      ring(black, 2, x, 104, 10);
      for (double s : {-1., 1.})
        place(x, 110, 1, s * (t - .13), [&] {
          poly(black, {{-9, 7}, {9, 7}, {0, 52}});
          oval(light, 0, 14, 3, 3);
        });
      break;
    }
    case 905: {
      wash(black, shadow);
      double x = 235 - 95 * t;
      box(local, x, 0, 170, 180);
      box(light, x + 3, 0, 3, 180);
      poly(black, {{0, 66}, {111, 105}, {105, 134}, {0, 144}});
      for (double side : {-1., 1.}) {
        line(accent, 19, {{x + side * 64, 114}, {x + side * 15, 93}});
        for (int j = 0; j < 4; j++)
          line(accent, 5,
               {{x + side * 17, 89. + j * 4}, {x + side * 4, 68. + j * 7}});
      }
      break;
    }
    case 906: {
      box(black, 192, 132, 130, 50);
      line(black, 3, {{178, 91}, {207, 20}});
      oval(black, 211, 32, 74, 24);
      line(black, 8, {{138, 120}, {132, 169}, {144, 169}});
      line(black, 8,
           {{152, 120},
            {169 + 34 * t, 159 - 31 * t},
            {184 + 34 * t, 159 - 31 * t}});
      face(146, 41);
      poly(black, {{81, 139},
                   {130, 75},
                   {129, 55},
                   {162, 59},
                   {158, 81},
                   {211, 140 - t * 28}});
      for (int j = 0; j < 12; j++)
        oval(black, 86 + j * 11, 137 - t * j * 2.45, 7, 6);
      bow(light, 2, {102, 128}, {113, 111}, {175, 133 - t * 24},
          {192, 120 - 21 * t});
      break;
    }
    case 907: {
      oval(black, 178, 82, 82, 82);
      oval(light, 178, 82, 70, 70);
      face(129, 56);
      for (int i = 0; i < 12; i++)
        poly(black, {{115, 52}, {77. + i * 6, 6. + i % 3 * 8}, {135, 41}});
      poly(black, {{16, 180}, {79, 66}, {133, 73}, {169, 180}});
      for (int j = 0; j < 6; j++)
        line(black, 2, {{132, 106}, {201 + 81 * t, 72. + j * 10}});
      ring(accent, 3, 121, 108, 8);
      line(accent, 3, {{120, 100}, {150, 107}, {123, 116}});
      break;
    }
    case 908: {
      wash(black, shadow);
      oval(accent, 249, 74, 44, 68);
      oval(black, 249, 74, 40, 64);
      face(115, 53);
      poly(black, {{0, 180}, {54, 32}, {138, 94}, {177, 180}});
      for (double x : {159., 251.}) {
        box(light, x - 17, 94, 34, 21);
        oval(local, x, 104, 5, 5);
      }
      poly(local,
           {{11, 180}, {77, 60}, {199, 61}, {125 + 94 * t, 119}, {225, 180}});
      break;
    }
    case 909: {
      wash(local, shadow);
      ring(light, 24, 202, 156, 135);
      poly(black, {{25, 180}, {90, 77}, {159, 88}, {210, 180}});
      face(138, 84);
      ring(accent, 4, 148, 91, 14);
      oval(black, 121, 53 + 48 * t, 88, 18);
      oval(black, 121, 36 + 48 * t, 44, 32);
      break;
    }
    }
  }

  void architecture(int id) {
    wash(shadow, light);
    switch (id) {
    case 910:
      for (int i = 0; i < 4; i++)
        for (double s : {-1., 1.}) {
          double x = 160 + s * (46 + i * 34), y = 51 - i * 18 + 41 * t;
          box(i == 3 ? black : local, x - 8, y + 65, 17, 180);
          for (int j = 0; j < 3; j++)
            bow(j == 1 ? local : black, 4, {x + j * 4, 190},
                {x + j * 4, y + 12}, {x, y + 23}, {160, y + j * 4});
          oval(accent, 160, y, 5, 5);
        }
      line(black, 2, {{113, 0}, {113, 133 - 76 * t}});
      box(accent, 100, 132 - 76 * t, 26, 17);
      break;
    case 911:
      wash(light, local);
      for (int i = -1; i <= 1; i++)
        for (double s : {-1., 1.}) {
          double x = 160 + i * 68;
          bow(black, 7, {x, 5}, {x + s * 72, 45}, {x - s * 12, 56},
              {x + s * 26, 106});
          bow(shadow, 4, {x, 7}, {x + s * 29, 23}, {x - s * 23, 86}, {x, 108});
          bow(shadow, 4, {x, 110}, {x + s * 18, 134}, {x - s * 35, 160},
              {x, 184});
        }
      poly(accent, {{143, 116}, {178, 132}, {155, 166}});
      box(shadow, 0, 110, 320, 70, t * .71);
      break;
    case 912:
      for (int i = 0; i < 7; i++) {
        Ink c = i == 6 ? light : i % 2 ? shadow : local;
        double x = 145 + i * 7, r = 101 - i * 11;
        oval(c, x, 110, r, r);
        box(c, x - r, 110, r * 2, 80);
      }
      poly(black,
           {{151, 78}, {151 + 69 * t, 99}, {151 + 69 * t, 181}, {151, 181}});
      dancer(137 + 62 * t, 173, .76, accent, .8, 4);
      break;
    case 913:
      for (int i = 0; i < 9; i++)
        bow(black, 4, {5. + i * 42, 185}, {10. + i * 42, 38},
            {80. + i * 20, 42}, {160, -10});
      place(161, 99, 1, -t * .7, [&] {
        box(black, 0, -66, 72, 66);
        box(accent, 5, -61, 62, 56);
      });
      ring(black, 7, 152, 91, 16);
      bow(local, 6, {54, 176}, {73, 70}, {147, 146}, {191, 145 - 62 * t});
      break;
    case 914:
      wash(black, shadow);
      for (double s : {-1., 1.})
        for (int i = 0; i < 6; i++)
          box(i % 2 ? shadow : local, 160 + s * (68 + i * 16) - 8, 14. * i, 16,
              190);
      for (int i = -6; i <= 6; i++)
        line(light, 3,
             {{160, 63}, {160 + 60 * sin(i * .22), 63 - 56 * cos(i * .22)}});
      line(accent, 6,
           {{160, 63}, {160 + 51 * sin(2 * t - 1), 63 - 51 * cos(2 * t - 1)}});
      for (int j = -7; j <= 7; j++)
        box(j == 0 ? black : accent, 159 + 8 * j, 68,
            j ? 2 : 4 + 25 * max(t - .5, 0.), 116);
      break;
    case 915:
      wash(light, shadow);
      box(shadow, 76 + 78 * t, 52, 48, 117);
      poly(black, {{0, 0}, {311, 28}, {246, 65}, {0, 90}});
      poly(local, {{0, 0}, {311, 0}, {311, 28}, {0, 39}});
      for (int i = 0; i < 18; i++)
        line(shadow, 1, {{i * 18., 0}, {i * 18. - 10, 36}});
      for (int j = 0; j < 15; j++)
        line(light, 1, {{257. + j * 5, 25}, {249. + j * 5, 172}}, .7);
      oval(accent, 225, 101, 39 - 32 * t, 12 + 12 * t);
      box(black, 223, 100, 3, 55);
      break;
    case 916:
      wash(light, local);
      box(shadow, 0, 0, 72, 180);
      for (int j = 0; j < 14; j++)
        box(black, 49 + j * 18, 168 - j * 10, 19, 12);
      line(accent, 4, {{45, 132}, {288, 0}});
      dancer(107 + 121 * t, 141 - 68 * t, .8, black, .7, 1);
      line(light, 10,
           {{43 + 121 * t, 105 - 68 * t}, {182 + 121 * t, 92 - 68 * t}});
      for (int j = 0; j < 8; j++)
        box(shadow, j * 49 - 14 * t, 0, 4, 180);
      break;
    case 917:
      oval(light, 145, 35, 90, 25);
      for (int j = 0; j < 2; j++) {
        double y = 38 + 76 * j;
        for (int i = 0; i < 31; i++)
          box(local, 5. + i * 11, y + 26 * sin(i * .15 + j * 3), 5, 40);
        for (double h : {0., 36.})
          bow(shadow, 6, {0, y + h}, {105, y + h + 95 * (1 - j * 2)},
              {197, y + h - 38 * (1 - j * 2)}, {325, y + h - 20 * (1 - j * 2)});
      }
      line(black, 12, {{72, 149}, {129 + 36 * t, 120 - 28 * t}});
      line(black, 10, {{249, 43}, {213 - 25 * t, 81}});
      box(accent, 120 + 36 * t, 93 - 28 * t, 39, 23);
      break;
    }
  }
  void art(int id) {
    wash(light, local);
    switch (id) {
    case 920:
      for (int i = -5; i < 6; i++)
        line(shadow, 1, {{160, 69}, {160. + i * 73, 182}});
      for (int i = 0; i < 6; i++)
        box(shadow, 0, 88 + i * i * 4, 320, 1);
      for (int i = 0; i < 5; i++) {
        oval(shadow, i * 72 + 12, 55, 31, 31);
        box(shadow, i * 72 - 19, 55, 62, 42);
      }
      for (double s : {-1., 1.}) {
        place(160 + s * 62, 148, 1, 0,
              [&] { dancer(0, 0, 1.26, black, -s, 1); });
        line(light, 8, {{160 + s * 55, 84}, {160 + s * 16, 100}});
      }
      oval(accent, 138 + 44 * t, 92, 19, 10);
      break;
    case 921:
    case 923: {
      bool tall = id == 923;
      for (int i = 0; i < 3; i++) {
        double x = tall ? 147 + 36 * cos(i * 3.) : 160 + (i - 1) * 76,
               y = tall     ? 34 + 45 * i
                   : i == 1 ? 35
                            : 89;
        poly(i == 1 ? shadow : local,
             {{x - 13, y + 8}, {x + 15, y + 9}, {x + 69, 193}, {x - 55, 182}});
        place(x, y, 1, t * (i - 1) * .52, [&] { face(0, 0); });
        line(light, 11, {{x + 14, y + 32}, {x + 42, y + 63}, {167, 128}});
      }
      if (tall)
        bow(accent, 14, {154, 18}, {272, 69}, {80, 82}, {94 + 100 * t, 179});
      else
        poly(light, {{142 - 54 * t, 117},
                     {186 + 50 * t, 128},
                     {177 + 42 * t, 166},
                     {140 - 37 * t, 152}});
      break;
    }
    case 922:
      wash(black, shadow);
      box(light, 28, 8, 81, 138);
      box(local, 27, 5, 42 * t, 142);
      box(shadow, 74, 0, 4, 152);
      box(shadow, 19, 60, 101, 4);
      oval(local, 213, 117, 57, 51);
      box(local, 181, 56, 62, 34);
      oval(black, 211, 57, 31, 6);
      oval(light, 199, 109, 35, 27);
      box(shadow, 181, 86, 20 + 32 * t, 47);
      bow(accent, 3, {34, 190}, {129, 71}, {94, 156}, {139, 86});
      line(light, 2, {{138, 86}, {159, 53}});
      break;
    case 924:
      wash(black, shadow, 320, 0);
      poly(local, {{0, 5}, {0, 106}, {101 + 70 * t, 137}, {131 + 70 * t, 83}});
      oval(light, 108 + 70 * t, 112, 39, 30);
      for (int i = 0; i < 4; i++)
        line(light, 8,
             {{106 + 70 * t, 103. + i * 8}, {156 + 57 * t, 89. + i * 9}});
      box(black, 184, 68 + 21 * t, 45, 38);
      box(accent, 193, 58 + 21 * t, 26, 12);
      oval(light, 204, 120 + 44 * t, 4, 7);
      line(local, 10, {{0, 156}, {140, 156}});
      break;
    case 925:
      for (int j = 0; j < 38; j++)
        oval(j % 2 ? local : shadow, 160 + 154 * cos(j), 81 + 87 * sin(j),
             17 + j % 22, 23);
      bow(shadow, 11, {0, 56}, {89, 1}, {106, 72}, {219, 37 - 23 * t});
      line(accent, 4, {{171, 44 + 66 * t}, {176, 68 + 66 * t}});
      oval(accent, 176, 77 + 66 * t, 41, 9);
      oval(accent, 176, 63 + 66 * t, 20, 19);
      break;
    case 926:
      for (int j = 0; j < 464; j++)
        box(j % 5 == 1 ? shadow
            : j % 3    ? local
                       : light,
            (j * 51) % 321, (j * 331) % 182, 8 + j % 21, 3, .75);
      poly(black, {{0, 65}, {248, 46}, {178, 103}, {0, 123}});
      place(143, 66, 1, .3 + 1.1 * t, [&] {
        line(light, 5, {{-39, 0}, {103, 0}});
        oval(accent, 108, 0, 27, 10);
      });
      break;
    case 927:
      wash(shadow, light);
      line(black, 20, {{-10, 174}, {331, 79}});
      box(black, 29, 0, 28, 181);
      dancer(139 + 54 * t, 135 - 15 * t, .85, black, .7, 1);
      place(143 + 54 * t, 51 - 14 * t, 1, .34 - .74 * t, [&] {
        line(black, 3, {{0, 0}, {0, 43}});
        oval(accent, 0, 0, 49, 14);
      });
      for (int i = 0; i < 60; i++)
        line(shadow, 1, {{i * 7., -4}, {i * 7. - 58 - 30 * t, 187}}, .5);
      break;
    case 928:
      for (int j = 0; j < 12; j++) {
        double x = (j * 133) % 310;
        poly(j % 2 ? shadow : local,
             {{x, 10. + j * 5}, {x + 77, 23. + j * 8}, {x - 30, 180}});
      }
      for (double s : {-1., 1.})
        place(154, 88, 1, s * (.08 + t * .48), [&] {
          ring(black, 10, -79, 0, 24);
          line(black, 14, {{-57, 0}, {0, 0}});
          poly(s < 0 ? light : accent, {{-13, -8}, {134, 0}, {0, 10}});
        });
      oval(black, 154, 88, 6, 6);
      break;
    }
  }

  void animation(int id) {
    wash(light, local);
    switch (id) {
    case 930:
      oval(light, 160, 90, 88, 88);
      oval(black, 160, 90, 4, 4);
      for (int j = 0; j < 12; j++)
        place(160, 90, 1, tau * (j + t * 2) / 12, [&] {
          box(black, -1, -87, 2, 12);
          place(0, -54, .34, j * tau / 12,
                [&] { dancer(0, 32, 1, accent, sin(j), 21 * cos(j)); });
        });
      ring(black, 2, 160, 90, 72);
      break;
    case 931:
      box(black, 0, 0, 36, 180);
      box(black, 288, 0, 32, 180);
      place(99, 64, 1.9, .35 * t, [&] {
        face(0, 0, black);
        oval(light, 10, -3, 3, 2);
      });
      poly(black, {{5, 180}, {87, 70}, {145, 111}, {160, 180}});
      line(black, 17, {{74, 121}, {154, 150}, {211 - 67 * t, 98}});
      ring(black, 10, 208 - 67 * t, 62, 30);
      line(black, 10,
           {{239 - 67 * t, 62}, {311 - 67 * t, 62}, {311 - 67 * t, 78}});
      break;
    case 932:
      box(black, 88, 0, 13, 180);
      oval(black, 81, 91, 16, 13);
      for (int i = 0; i < 3; i++)
        bow(black, 7, {79., 88. + i * 8}, {34., 123. + i * 8},
            {164., 43. + i * 8}, {78., 96. + i * 8});
      dancer(170 + 85 * t, 151, 1.31, black, .65, 12);
      bow(black, 9, {86, 108}, {126, 157}, {112 + 45 * t, 41},
          {180 + 85 * t, 81});
      break;
    case 933:
      for (int i = 0; i < 4; i++)
        oval(local, 106 * i - 21 * t, 113, 88, 63);
      box(shadow, 59 - 12 * t, 24, 17, 59);
      box(light, 0, 134, 320, 46);
      line(shadow, 9, {{186 - 70 * t, 155}, {211 - 70 * t, 120}});
      dancer(160, 145, .96, black, .65, 3);
      dancer(160, 145, .9, accent, .65, 3);
      for (int i = 0; i < 8; i++) {
        oval(black, i * 69 - 102 * t, 1, 46, 22 + i % 3 * 9);
        oval(black, i * 69 - 140 * t, 183, 46, 18 + i % 4 * 4);
      }
      break;
    case 934:
      wash(local, shadow);
      face(116, 56);
      poly(black, {{61, 136}, {82, 67}, {137, 77}, {159, 145}});
      box(shadow, 0, 135, 320, 45);
      box(light, 174 + 82 * max(0., 2 * t - 1), 128, 66, 7);
      line(black, 11, {{116, 87}, {161, 124}, {204, 73 + 24 * min(1., t * 2)}});
      box(accent, 184, 86 + 24 * min(1., t * 2), 38, 18);
      break;
    case 935:
      dancer(132, 166, 1.7, black, .8 - .6 * t, -11);
      place(37, 0, 1, 0, [&] {
        poly(accent, {{139 - 20 * t, 37 - 15 * t},
                      {232 - 20 * t, 47 - 15 * t},
                      {221 - 20 * t, 101 - 15 * t},
                      {134 - 20 * t, 93 - 15 * t}});
      });
      line(black, 6,
           {{143, 77}, {176, 113 - 13 * t}, {212 - 16 * t, 99 - 15 * t}});
      for (int i = 0; i < 6; i++)
        line(shadow, 1, {{118. + i * 2, 117}, {90. + i * 3, 155}});
      break;
    case 936:
      wash(black, local);
      bow(light, 61, {200, 0}, {375, 64}, {-39, 91}, {90, 180});
      oval(black, 205 - 112 * t, 70 + 44 * t, 28, 8);
      oval(light, 205 - 112 * t, 69 + 44 * t, 22, 4);
      for (int x = 0; x < 320; x += 3)
        for (int y = 0; y < 180; y += 3)
          box(black, x, y, 1, 2, .48);
      break;
    case 937:
      wash(shadow, local);
      for (int i = 0; i < 28; i++)
        bow(i % 2 ? shadow : light, 1.8, {0, 20. + i * 6}, {87, 136.},
            {102, 52.}, {118 + 121 * t, 79. + i});
      place(110 + 120 * t, 90, 1, 0, [&] {
        poly(accent, {{-71, -25}, {-27, 0}, {-66, 22}});
        oval(accent, 0, 0, 44, 19);
        oval(black, 28, -6, 3, 3);
        bow(light, 5, {41, -7}, {48, -3}, {48, 3}, {43, 12});
      });
      break;
    case 938:
      wash(shadow, local);
      oval(black, 151, 103, 43, 59);
      oval(light, 151, 127, 24, 26);
      oval(light, 154, 91, 21 + 13 * t, 20 + 22 * t);
      for (int j = 0; j < 5; j++)
        oval(light, 122 + j * 16, 51 - 16 * t - j * 2, 6 + j, 8 + j, t);
      for (int i = 0; i < 4000; i++)
        box(i % 2 ? black : accent, (31 * i) % 323, (i * 89 + i / 12) % 182, 1,
            1, .53);
      break;
    case 939:
      wash(black, shadow);
      box(accent, 148, 76, 108, 33);
      for (int j = 0; j < 4; j++)
        bow(light, 1, {0, 150. + j}, {178 + 50 * t, 97. + j},
            {40 + 184 * t, 55. - j}, {231 + 60 * t, 14. + j});
      line(light, 2, {{50 + 120 * t, 106}, {167 + 84 * t, 148}, {263, 111}});
      break;
    }
  }
  void myth(int id) {
    wash(black, shadow);
    switch (id) {
    case 940:
      for (int j = 0; j < 4; j++)
        line(local, 10,
             {{104. + j * 23, 159. - j * 22},
              {104. + j * 23, 12. + j * 22},
              {305. - j * 23, 12. + j * 22},
              {305. - j * 23, 164. - j * 22}});
      dancer(48, 142, 1.3, local, .3, 1);
      ring(light, 5, 74, 81, 14 - 6 * t);
      bow(light, 2, {75, 81}, {85, 166 - 103 * t}, {93, 126 - 109 * t},
          {91, 157});
      line(
          light, 2,
          {{91, 157}, {90, 173}, {116, 173}, {116, 23}, {294, 23}, {294, 156}});
      break;
    case 941:
      box(local, 0, 15, 320, 165);
      box(black, 120, 71, 80, 109);
      box(light, 125, 71, 30, 109);
      for (double s : {-1., 1.})
        place(160, 42, 1.42, 0, [&] {
          cairo_scale(cr, s, 1);
          face(9, 0, accent);
        });
      for (int i = 0; i < 6; i++)
        box(shadow, 62 * i, 83, 10, 102);
      dancer(102 + 133 * t, 160, .8, t == .5 ? accent : black, .7, 1);
      break;
    case 942:
      wash(shadow, local);
      oval(accent, 160, 241, 339, 121);
      poly(shadow, {{0, 127},
                    {87, 98},
                    {112, 110},
                    {136, 100},
                    {206, 123},
                    {243, 108},
                    {320, 116},
                    {320, 133},
                    {0, 141}});
      oval(light, 138, 146, 101, 8);
      for (double x : {-83., 216.})
        oval(shadow, x + 84 * t, 144, 122, 16);
      dancer(151, 149, .28, black, .1, 0);
      break;
    case 943:
      wash(black, local);
      for (int i = 0; i < 11; i++) {
        double x = i * 36 - 20;
        box(i % 2 ? black : shadow, x, 0, 28, 149);
        line(shadow, 5, {{x, 45}, {x - 25, 17}});
      }
      dancer(117, 169, .98, light, .72, 1);
      dancer(173, 164, 1.18, accent, 1 - t, -9);
      line(light, 7, {{126, 121}, {147, 115}, {168 - 11 * t, 107}});
      bow(black, 15, {205, 185}, {199, 138}, {249, 151}, {253, 115});
      break;
    case 944:
      wash(light, local);
      poly(shadow, {{0, 12},
                    {74, 23},
                    {113, 2},
                    {203, 22},
                    {233, 14},
                    {320, 64},
                    {291, 74},
                    {46, 74}});
      for (int i = 0; i < 5; i++)
        dancer(23 + i * 48 + 61 * t, 163, .52 + i * .037, shadow, .5, 3);
      dancer(153, 168, 1.03, accent, 0, 1);
      line(accent, 6, {{155, 116}, {163, 75}, {180, 75}});
      for (int i = 0; i < 40; i++) {
        double x = i * 9;
        line(local, 2, {{x, 0}, {x - 15, x < 61 || x > 304 ? 180. : 61.}});
      }
      break;
    }
  }

  void ancient(int id) {
    wash(black, shadow, 261, 175);
    oval(black, 155, 161, 99, 10, .65);
    switch (id) {
    case 950:
      ring(local, 14, 174 + 41 * t, 72, 41);
      box(local, 167 + 41 * t, 6, 14, 29);
      oval(local, 133, 118, 54, 46);
      oval(local, 127, 69, 32, 28);
      oval(light, 127, 75, 27, 19);
      line(black, 4, {{110, 71}, {119, 72}});
      line(black, 4, {{135, 71}, {144, 72}});
      oval(accent, 127, 86, 8, 2);
      oval(shadow, 132, 126, 26, 21);
      oval(light, 132, 110, 24, 7);
      for (double s : {-1., 1.})
        line(light, 7,
             {{132 + s * 36, 102}, {132 + s * 29, 125}, {132 + s * 17, 121}});
      break;
    case 951:
      place(160, 94, 1, t * .41 - .2, [&] {
        for (double x : {-32., 32.})
          box(local, x - 7, -77, 14, 47);
        box(accent, -33, -71, 66, 8);
        oval(local, 0, 9, 81, 59);
        for (int i = -2; i < 3; i++)
          bow(shadow, 3, {-60., i * 17.}, {-27., i * 17. + 12},
              {20., i * 17. + 13}, {60., i * 17.});
        poly(black, {{-57, -20},
                     {-21, -13},
                     {3, 0},
                     {56, -16},
                     {32, 7},
                     {-2, 17},
                     {-32, 26},
                     {-20, 6}});
        oval(light, 30, 7, 7, 24, .5);
      });
      break;
    case 952:
      box(local, 22, 22, 268, 140);
      for (int i = 0; i < 62; i++)
        box(shadow, 24 + 4 * i, 22, 1, 136, .5);
      for (int i = 0; i < 9; i++)
        for (int j = 0; j < 4; j++)
          line(light, 2,
               {{30. + 28 * i, 26. + 3 * j},
                {44. + 28 * i, 41. + 3 * j},
                {55. + 28 * i, 33. + 3 * j}});
      poly(accent, {{289, 159}, {288, 151 - 86 * t}, {266 - 94 * t, 158}});
      line(light, 3, {{288, 151 - 86 * t}, {266 - 94 * t, 158}});
      break;
    case 953:
      poly(local, {{76, 47}, {241, 47}, {204, 163}, {116, 163}});
      for (int i = 0; i < 5; i++)
        ring(local, 11, 101 + 31 * i, 43 - 10 * sin(i * 3), 17);
      for (int i = 0; i < 96; i++) {
        int j = i % 16, k = i / 16;
        line(shadow, 2,
             {{110. + k * 3 + 6 * j, 66. + 14 * k},
              {115. + k * 3 + 6 * j, 59. + 14 * k}});
      }
      bow(light, 5, {125, 141}, {241, 123}, {243, 47 - 42 * t},
          {325, 103 - 52 * t});
      break;
    case 954:
      poly(local, {{55, 149}, {103, 64}, {191, 53}, {260, 159}, {59, 160}});
      oval(light, 148, 38, 19, 24);
      box(light, 139, 49, 21, 19);
      for (int j = 0; j < 7; j++)
        for (int i = 0; i < 8 + j * 2; i++) {
          double x = 106 - 5 * j + i * 7;
          line(shadow, 3, {{x, 72. + j * 12}, {x + 5, 80. + j * 12}});
        }
      poly(light, {{61 + 111 * t, 144},
                   {118 + 58 * t, 65},
                   {128 + 58 * t, 64},
                   {72 + 111 * t, 144}});
      break;
    case 955:
      wash(light, accent);
      box(shadow, 151, 35, 18, 139);
      for (double s : {-1., 1.}) {
        double x = 160 + s * (104 - 68 * t);
        bow(local, 15, {160, 133}, {x, 114}, {x, 19}, {160, 62});
        oval(shadow, 160 + 16 * s, 56, 17, 11);
        oval(light, 160 + s * 12, 52, 3, 3);
      }
      oval(black, 160, 29, 18, 23);
      oval(accent, 160, 23, 11, 9);
      break;
    case 956:
      box(local, 0, 85, 320, 91);
      for (int j = 0; j < 2 + 4 * t; j++) {
        double x = 27 + j * 34;
        oval(light, x, 126, 13, 6);
        line(shadow, 3,
             {{x - 10, 143}, {x - 9, 127}, {x + 7, 127}, {x + 10, 143}});
        line(light, 4, {{x + 9, 125}, {x + 12, 115}, {x + 7, 109}});
      }
      box(accent, 67 + 161 * t, 52, 50, 106);
      oval(shadow, 92 + 161 * t, 52, 25, 11);
      oval(black, 92 + 161 * t, 52, 7, 3);
      for (int i = 0; i < 6; i++)
        line(black, 3,
             {{70 + 161 * t, 66. + i * 12},
              {91 + 161 * t, 79. + i * 12},
              {112 + 161 * t, 67. + i * 12}});
      break;
    case 957:
      for (int i = 0; i < 9; i++)
        place(34 + i * 32, 71 + 31 * sin(i * .5) * (1 - t), 1,
              .38 * cos(i * .5) * (1 - t), [&] {
                box(local, -17, -32, 34, 72);
                box(light, -17, -27, 34, 2);
                box(shadow, -17, 33, 34, 3);
                oval(shadow, 0, 8, 12, 5);
                line(shadow, 3, {{-12, 21}, {-7, 7}, {8, 7}, {12, 19}});
                line(black, 3, {{7, 8}, {9, -7}, {15, -9}});
                line(black, 2, {{9, -7}, {3, -18}});
              });
      break;
    case 958:
      for (int i = 0; i < 18; i++)
        line(local, 1, {{0., i * 11.}, {320., i * 11. - 10}}, .6);
      for (Ink c : {black, light})
        place(160 + (c == black ? 18 * (1 - t) : 0), 88, 1, 0, [&] {
          for (double s : {-1., 1.})
            for (int j = 0; j < 6; j++)
              bow(c, 5, {s * 11, 56}, {s * 62, 18. + j * 7},
                  {s * 94, -31. + j * 12}, {s * 108, -55. + j * 14});
          box(c, -111, -62, 222, 10);
          box(c, -111, 52, 222, 10);
          for (int x : {-111, 102})
            box(c, x, -62, 9, 124);
        });
      bow(accent, 4, {149, 144}, {98, 106}, {66, 57}, {52, 33});
      break;
    case 959:
      wash(local, light);
      ring(black, 9, 221, 68, 31);
      oval(black, 151, 72, 79, 49);
      box(black, 140, 109, 22, 42);
      oval(black, 151, 151, 53, 8);
      oval(shadow, 151, 49, 78, 27);
      oval(black, 151, 52, 72, 19);
      oval(light, 94 + 106 * t, 90, 4, 12);
      oval(light, 145 + 12 * t, 132, 2, 12);
      break;
    case 960:
      oval(local, 160, 90, 112, 81);
      oval(black, 160, 90, 32, 28);
      box(light, 138, 69, 44, 42);
      for (int j = 0; j < 4; j++)
        place(160, 90, 1, tau * (j + .5) / 4, [&] {
          line(shadow, 4, {{26, 0}, {58, 0}});
          for (int k = -1; k < 2; k++)
            oval(accent, 65 - abs(k) * 5, k * 9, 17, 5);
        });
      oval(light, 125 + 64 * t, 93, 15, 66, .39);
      break;
    case 961:
      box(local, 81, 20, 158, 138);
      oval(local, 160, 158, 79, 11);
      oval(shadow, 160, 20, 79, 10);
      for (int y : {37, 138})
        box(black, 81, y, 158, 5);
      for (double s : {-1., 1.})
        place(182 + s * 41 - 42 * t, 77, .76, 0, [&] {
          cairo_scale(cr, -s, 1);
          face(0, 0);
          poly(shadow, {{-24, 68}, {-11, 13}, {4, 17}, {31, 66}});
          line(light, 8, {{0, 23}, {29, 42}, {52, 28}});
        });
      box(accent, 168 - 42 * t, 91, 28, 8);
      break;
    case 962:
      oval(local, 160, 90, 108, 66);
      box(local, 52, 27, 216, 64);
      box(black, 154, 24, 12, 132);
      for (double s : {-1., 1.}) {
        double x = 160 + s * 53;
        for (int j = 0; j < 10; j++)
          ring(shadow, 2, x + 34 * cos(j * .63), 84 + 34 * sin(j * .63), 7);
        oval(shadow, x, 84, 29, 21);
        oval(light, x, 84, 15, 14);
        oval(black, x + s * 4, 84, 8, 9);
      }
      oval(accent, 98 + t * 124, 89, 13, 55, .52);
      break;
    case 963:
      place(159, 88, 1, -.38 + .28 * t, [&] {
        oval(light, 0, -53, 18, 24);
        box(light, -7, -37, 14, 29);
        poly(light, {{-32, -16}, {32, -16}, {18, 57}, {0, 80}, {-19, 57}});
        poly(local, {{0, -61}, {7, -46}, {-1, -45}});
        line(accent, 2, {{-6, -30}, {2, -27}});
        for (double s : {-1., 1.})
          line(local, 4, {{26 * s, -5}, {18 * s, 25}, {-16 * s, 14 + 9 * s}});
      });
      break;
    case 964:
      wash(accent, black);
      for (int j = 0; j < 9; j++)
        bow(shadow, 15, {j * 45., 0}, {150., 123}, {140., 99}, {j * 49., 188});
      place(156, 85, 1, .48 * t, [&] {
        ring(light, 8, 0, -57, 8);
        oval(local, 0, 0, 57, 51);
        oval(black, 8, 2, 23, 16);
        poly(light, {{-37, -36},
                     {-14, -57},
                     {19, -46},
                     {36, -22},
                     {1, -27},
                     {12, -13}});
        oval(black, -6, -37, 5, 5);
        bow(light, 8, {-33, 26}, {-10, 54}, {49, 31}, {46, 1});
      });
      break;
    }
  }

  void pop(int id) {
    wash(shadow, local);
    switch (id) {
    case 965:
      poly(black, {{0, 150}, {121, 85}, {213, 98}, {281, 180}, {0, 180}});
      poly(shadow, {{67, 63},
                    {91, 14},
                    {176, 4},
                    {203, 61},
                    {191, 116},
                    {153, 138},
                    {96, 103}});
      poly(light, {{101, 38},
                   {163, 24},
                   {192, 57},
                   {176, 64},
                   {191, 88},
                   {171, 117},
                   {145, 131},
                   {161, 93},
                   {138, 61}});
      line(black, 6, {{143, 56 - 5 * t}, {174, 53}});
      line(black, 3, {{145, 94}, {176, 89}});
      place(254, 145 - 79 * t, 1, .48, [&] {
        line(light, 3,
             {{6, 13}, {6, -15}, {-7, -15}, {-7, 18}, {2, 18}, {2, -8}});
        oval(black, 1, 29, 18, 16);
      });
      break;
    case 966:
      for (int j = 0; j < 4; j++)
        place(76 + 166 * (j % 2), 43 + j / 2 * 90, 1, 0, [&] {
          box(black, -75, -40, 150, 80);
          face(-11, 5, local);
          for (int i = 0; i < 1 + j * 9 * t; i++) {
            oval(accent, -9 + i * 2 * cos(i), -12 + i * sin(i), 3, 3);
            if (i % 6 == 0)
              ring(light, 1, -9, -12, i);
          }
        });
      break;
    case 967:
      for (int x : {105, 215}) {
        oval(black, x, 44, 37, 29);
        oval(accent, x, 39, 30, 23);
      }
      line(light, 16, {{167, 104}, {93 + 122 * t, 47}});
      box(black, 0, 96, 320, 84);
      for (double x : {120., 200.}) {
        oval(light, x, 135, 32, 28);
        oval(black, x + 14 - 29 * t, 137, 8, 11);
      }
      oval(accent, 249, 129, 5, 10);
      break;
    case 968:
      wash(light, local);
      box(accent, 0, 61, 97, 62);
      for (double x : {19., 72.})
        ring(black, 6, x, 135, 16);
      for (int j = 0; j < 4; j++)
        oval(local, j * 23 + 12, 57, 13, 9);
      dancer(172, 159, 1.28, black, .6, -5);
      place(184, 67, 1, -.38 * t, [&] {
        cairo_scale(cr, -1, 1);
        face(0, 0);
      });
      line(black, 3, {{204, 87}, {269, 119}});
      oval(shadow, 268, 131, 31, 20);
      oval(black, 248, 112, 19, 17);
      poly(black, {{245, 108}, {253, 101}, {264, 121 - 42 * t}});
      oval(light, 242, 108, 3, 4);
      break;
    case 969:
      box(shadow, 0, 150, 320, 30);
      oval(light, 163, 146, 126, 21);
      for (int j = 0; j < 8; j++) {
        oval(shadow, 147 + j * j * t * 1.52, 134 - j * 11, 66, 14);
        oval(local, 147 + j * j * t * 1.52, 130 - j * 11, 65, 13);
      }
      oval(accent, 151 + 88 * t, 30, 14, 16);
      break;
    case 970:
      wash(shadow, black);
      box(local, 113, 26 + 37 * t, 84, 66);
      for (int x : {127, 169})
        box(black, x, 36 + 37 * t, 13, 15);
      box(black, 145, 67 + 37 * t, 16, 6 + 12 * t);
      box(light, 0, 119, 89, 61);
      box(light, 213, 119, 109, 61);
      line(accent, 7, {{247, 123}, {221 + 52 * t, 61}});
      box(accent, 212 + 52 * t, 51, 19, 19);
      place(88, 121, 1, t * 1.4, [&] { box(local, 0, 0, 126, 9); });
      break;
    case 972:
      wash(black, shadow);
      for (int j = 0; j < 6; j++)
        ring(local, 3, 151, 154, 29 * j + 16);
      oval(light, 252, 31, 27, 27);
      for (int i = 0; i < 9; i++)
        box(shadow, 234 + 12 * (i % 3), 14 + 12 * (i / 3), 8, 8);
      dancer(170, 154, 1.62, light, t - .4, 18);
      oval(accent, 114 + 68 * t, 165, 41, 6);
      break;
    case 973:
      poly(accent, {{0, 0}, {183, 0}, {121, 180}, {0, 180}});
      poly(light, {{181, 0}, {320, 0}, {320, 180}, {267, 180}});
      dancer(190 - 52 * t, 172, 1.69, shadow, 1, -7);
      dancer(202 + 50 * t, 154, 1.42, black, -1, 3);
      dancer(84, 166, 1.61, black, .6, 2);
      break;
    case 974:
      wash(local, accent);
      dancer(142, 150, 1.72, light, 1, 8);
      place(142, 147, 1, .62 * t, [&] {
        dancer(0, 0, 1.72, black, 1, 8);
        dancer(0, 0, 1.55, accent, 1, 8);
      });
      break;
    case 975:
      for (int i : {-2, 2, -1, 1, 0}) {
        double s = 1.6 - .41 * abs(i), x = 160 + i * (21 + t * 36);
        dancer(x, 161 - abs(i) * 10, s, i == 0 ? light : black, i * .22,
               12 * t);
        line(accent, 4,
             {{x - 13 * s, 161 - abs(i) * 10 - 51 * s},
              {x + 14 * s, 161 - abs(i) * 10 - 51 * s}});
      }
      break;
    case 976:
      for (int i = 0; i < 20; i++) {
        box(shadow, 17 * (i % 10) * 2, 91 * (i / 10), 29, 80);
        box(local, 17 * (i % 10) * 2, 91 * (i / 10), 29, 9);
      }
      box(light, 0, 86, 320, 11);
      box(accent, 117 + 94 * t, 28, 64, 126);
      dancer(98 + 94 * t, 133, .77, black, .8, 4);
      break;
    case 977:
      for (int j = 0; j < 15; j++) {
        double x = 30 + j % 5 * 65, y = 16 + j / 5 * 57;
        box(light, x - 16, y, 33, 41);
        box(accent, x - 15, y + 9, 31, 21);
        oval(black, x, y, 17, 5);
        oval(local, x, y - (j == 6 + int(3 * t) ? 9 : 1), 16, 4);
        for (int k = 0; k < 12; k++)
          oval(black, x - 13 + k % 4 * 4, y + 11 + k / 4 * 6, 1, 1);
      }
      break;
    case 978:
      box(light, 21, 14, 276, 150);
      box(shadow, 154, 14, 5, 150);
      place(154 + 46 * t, 59 + 47 * t, 1, -.28 + t * .48, [&] {
        box(black, -107, -33, 215, 68);
        for (int x : {-66, 0, 66}) {
          box(local, x - 28, -25, 55, 50);
          face(x, 4);
        }
      });
      poly(accent, {{164, 34},
                    {179, 65},
                    {218, 70},
                    {182, 91},
                    {198, 122},
                    {164, 101},
                    {122, 124},
                    {138, 89},
                    {108, 62},
                    {146, 63}});
      break;
    }
  }
  void reels(int id) {
    wash(light, local);
    switch (id) {
    case 980:
      wash(local, black, 0, 88);
      for (int j = 0; j < 4; j++)
        poly(shadow, {{j * 89., 36. + j * 5},
                      {70. + j * 84, 14. + j * 7},
                      {118. + j * 84, 83},
                      {j * 89., 81}});
      oval(light, 207, 41, 20, 20, .54);
      box(shadow, 189, 34, 41, 26);
      oval(black, 209, 46, 9, 10);
      box(black, 200, 45, 18, 14);
      poly(shadow, {{15, 180}, {191, 54}, {227, 54}, {298, 180}});
      for (double s : {-1., 1.})
        for (int j = 0; j < 7; j++) {
          double d = 6 + j * j * .69;
          box(shadow, 211 + d * (s < 0 ? -4 : 1.9), 39 + d * 2, 2 + d * .11,
              5 + d * .91);
        }
      for (int j = 0; j < 6; j++)
        dancer(208 - j * 13 + 7 * t, 64 + j * j * 4, .14 + j * .18, local, .5,
               1);
      for (double x : {47., 114.})
        dancer(x, 235, 2.4, black, .2, 14);
      for (double x : {47., 114.})
        line(black, 11, {{x + 5, 101}, {x + 24, 78}, {x + 17, 42}});
      line(light, 2, {{45, 180}, {195, 60}});
      poly(accent, {{13, 17 + 41 * t},
                    {132, 39 - 32 * t},
                    {177, 74 - 34 * t},
                    {128, 58 - 29 * t},
                    {86, 71},
                    {13, 50 + 40 * t}});
      break;
    case 981:
      wash(black, shadow);
      for (int j = 0; j < 60; j++)
        box(light, j * 6, 0, 1, 180, .056);
      for (double y : {37, 91, 144})
        for (int i = -1; i < 12; i++) {
          double x = i * 31 + 12 * t;
          line(local, 5,
               {{x - 16, y},
                {x, y - 15},
                {x + 16, y},
                {x, y + 15},
                {x - 16, y}});
          box(light, x - 4, y - 4, 8, 8);
          for (int k = -3; k <= 3; k++)
            line(local, 2, {{x + 4 * k, y + 24}, {x + 4 * k + 3, y + 21}});
        }
      for (int j = 0; j < 8; j++)
        line(black, 2 + j,
             {{60. + j * 3, 181}, {140 + 85 * t + j * 3, 35. + j * 7}});
      dancer(112 + 45 * t, 118, .78, light, .4, 7);
      break;
    case 982:
      wash(black, shadow);
      for (int j = 0; j < 18; j++)
        box(local, 0, j * 11, 320, 1, .4);
      place(158, 90, .81 + .32 * t, -.1, [&] {
        box(black, -149, -87, 298, 174);
        box(shadow, -138, -77, 276, 150);
        poly(light, {{-132, -70}, {72, -70}, {-132, 38}});
        poly(accent, {{-94, 70}, {121, -58}, {121, 67}});
        for (int i = 0; i < 9; i++)
          box(black, -123 + 30 * i, 49, 21, 18);
        dancer(-39, 98, 2.16, black, .4, 8);
        line(light, 9, {{8, 32}, {43, -39}});
        line(black, 13, {{-32, -18}, {-8, 12}, {17, 9}});
        oval(local, 18, 8, 7, 9);
        ring(light, 7, 47, -46, 13);
        for (int j = 0; j < 3; j++)
          poly(light, {{58. + j * 16, 24. - j * 22},
                       {105. + j * 11, 4. - j * 21},
                       {82. + j * 14, 28. - j * 22},
                       {81. + j * 14, 15. - j * 22}});
      });
      break;
    case 983:
      wash(shadow, light, 0, 111);
      box(accent, 0, 110, 320, 36);
      for (int i = 0; i < 32; i++)
        line(local, 2, {{10. * i, 144}, {9. + 10 * i, 130}});
      box(shadow, 0, 145, 320, 37);
      for (int x : {31, 267}) {
        box(black, x, 63, 6, 85);
        for (int j = 0; j < 10; j++)
          oval(accent, x + 17 * cos(3 * j), 18 + j * 8, 19, 21);
        for (int j = 0; j < 6; j++)
          line(shadow, 2,
               {{1. * x + 3, 111. - 12 * j},
                {x + 24 * cos(3 * j), 94. - 12 * j}});
      }
      dancer(86 + 40 * t, 145, 1.23, black, .55, -2);
      line(local, 7, {{118 + 40 * t, 71}, {170 + 100 * t, 75}});
      for (int j = 0; j < 8; j++)
        line(black, 1,
             {{122 + 40 * t + j * (6 + 7 * t), 68},
              {122 + 40 * t + j * (6 + 7 * t), 74}});
      face(95 + 40 * t, 57, local);
      for (int x : {165, 219})
        place(x, 142, .9, -1.23, [&] {
          line(shadow, 4, {{0, 0}, {0, -46}, {28, -46}});
          line(shadow, 4, {{0, -18}, {22, -18}, {22, 0}});
        });
      box(black, 318 - 51 * t, 129, 46, 13);
      break;
    case 984:
      wash(black, local);
      poly(light, {{232, 0}, {287, 0}, {199, 142}, {102, 151}});
      for (double s : {-1., 1.})
        for (int i = 0; i < 3; i++)
          oval(i % 2 ? shadow : local, 160 + s * (104 + 22 * i + 45 * t), 13,
               17, 141);
      line(accent, 4, {{0, 172}, {320, 111}});
      dancer(133, 153, 1.55, black, .66, 9 * t);
      line(accent, 3, {{178, 142}, {190, 92}, {150, 92}, {156, 147}});
      poly(shadow, {{132, 68}, {152, 75}, {165, 121}, {93, 127}});
      face(148, 44);
      poly(accent, {{91, 50}, {158, 77}, {176, 44}, {149, 89}});
      line(light, 6, {{147, 83}, {187, 74}, {204, 71 - 29 * t}});
      for (int j = 0; j < 3; j++) {
        double x = 236 + j * 28, y = 34 + j * 14;
        oval(accent, x, y, 17, 17);
        line(light, 3, {{x - 13, y - 8}, {x + 12, y + 7}});
      }
      for (int i = 0; i < 28; i++)
        oval(black, 13 * i, 179 - 2 * i, 9, 11);
      break;
    case 985:
      wash(accent, shadow);
      poly(local,
           {{0, 108}, {125, 60}, {200, 86}, {320, 64}, {320, 180}, {0, 180}});
      for (int j = 0; j < 80; j++) {
        double x = j * 4, y = 95 + 11 * cos(j + 4 * t);
        line(light, 3, {{x, 162}, {x + 10, y}});
        oval(light, x + 10, y, 4, 10);
      }
      dancer(242, 125, .86, black, -.32, 14 - t * 25);
      dancer(89 + t * 92, 170, 1.93, black, .69, 3);
      face(107 + 92 * t, 35);
      poly(black, {{93 + 92 * t, 49},
                   {126 + 92 * t, 64},
                   {125 + 92 * t, 126},
                   {61 + 92 * t, 136}});
      line(accent, 3, {{107 + 92 * t, 44}, {143 + 92 * t, 41}});
      line(light, 3, {{149 + t * 92, 43}, {242 + 50 * t, 99}});
      for (int i = 0; i < 75; i++) {
        double x = i * 5, h = 45 + 24 * sin(i * 1.79),
               s = 18 * sin(i + t * 4) + 19 * t;
        line(local, 1, {{x, 182}, {x + s, 186 - h}});
        oval(light, x + s, 185 - h, 3, 7);
      }
      break;
    case 986:
      wash(black, shadow);
      for (int x : {15, 251})
        for (int j = 0; j < 4; j++) {
          box(local, x, 11 + 42 * j, 51, 34);
          box(black, x + 2, 13 + 42 * j, 47, 30);
          box(accent, x + 3, 16 + 42 * j, 4, 7);
        }
      for (double s : {-1., 1.})
        poly(local, {{158, 65}, {158 + 65 * s, 21}, {158 + 33 * s, 83}});
      dancer(158, 156, 1.77, local, t - .5, 13);
      dancer(158, 154, 1.64, light, t - .5, 13);
      line(accent, 6, {{271, 142}, {271, 156}, {287, 156}});
      for (int i = 0; i < 3; i++)
        box(accent, 255 - (64 + i * 9) * t, 139 - i * 9, 8, 8);
      break;
    }
  }
};
int main(int argc, char **argv) {
  if (argc != 7)
    return 2;
  int id = stoi(argv[1]);
  constexpr int w = 480, h = 270;
  array<unsigned long, 5> colors{};
  for (int i = 0; i < 5; i++)
    colors[i] = stoul(argv[2 + i], nullptr, 16);
  vector<int> previous;
  for (int j = 0; j < 3; j++) {
    auto surface = cairo_image_surface_create(CAIRO_FORMAT_RGB24, w, h);
    auto cr = cairo_create(surface);
    cairo_scale(cr, 1.5, 1.5);
    cairo_set_line_cap(cr, CAIRO_LINE_CAP_ROUND);
    cairo_set_line_join(cr, CAIRO_LINE_JOIN_ROUND);
    Canvas art{cr, colors, j * .5};
    if (id <= 909)
      art.goth(id);
    else if (id <= 917)
      art.architecture(id);
    else if (id <= 928)
      art.art(id);
    else if (id <= 939)
      art.animation(id);
    else if (id <= 944)
      art.myth(id);
    else if (id <= 964)
      art.ancient(id);
    else if (id <= 978)
      art.pop(id);
    else
      art.reels(id);
    if (cairo_status(cr) != CAIRO_STATUS_SUCCESS)
      return 3;
    cairo_destroy(cr);
    if (cairo_surface_write_to_png(surface, (to_string(j) + ".png").c_str()) !=
        CAIRO_STATUS_SUCCESS)
      return 4;
    cairo_surface_flush(surface);
    vector<int> current;
    int changed = 0, edges = 0;
    for (int y = 0; y < h; y++) {
      auto row = reinterpret_cast<unsigned *>(
          cairo_image_surface_get_data(surface) +
          y * cairo_image_surface_get_stride(surface));
      for (int x = 0; x < w; x++) {
        auto rgb = row[x];
        int l = (54 * ((rgb >> 16) & 255) + 183 * ((rgb >> 8) & 255) +
                 19 * (rgb & 255)) /
                256;
        auto n = current.size();
        if (j && abs(previous[n] - l) > 12)
          changed++;
        if ((x && abs(current[n - 1] - l) > 30) ||
            (y && abs(current[n - w] - l) > 30))
          edges++;
        current.push_back(l);
      }
    }
    previous = current;
    sort(current.begin(), current.end());
    cout << current[w * h * 99 / 100] - current[w * h / 100] << ' ' << edges
         << ' ' << changed << '\n';
    cairo_surface_destroy(surface);
  }
}
