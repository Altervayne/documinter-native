# Parity

Compile with the sample data (data.json):

    typst compile parity.typ

Compile with your own data (a path relative to the .typ file):

    typst compile --input data=your.json parity.typ

Dates are ISO strings (2026-09-14). Money is a JSON number in major units (euros for EUR), already rounded by
the sender. A missing optional value prints nothing, and so does a value of the wrong type.

The data is described in data.schema.json (JSON Schema); samples/ holds example files.

## Fields

| Path | Type | Format | Required | Note |
|---|---|---|---|---|
| `s0` | string | text | no |  |
| `n0` | number | number | no |  |
| `d0` | date | date | no |  |
| `b0` | boolean |  | no |  |
| `as0` | array of string | text | no |  |
| `an0` | array of number | number | no |  |
| `ad0` | array of date | date | no |  |
| `s1` | string | text | no |  |
| `n1` | number | number | no |  |
| `d1` | date | date | no |  |
| `b1` | boolean |  | no |  |
| `as1` | array of string | text | no |  |
| `an1` | array of number | number | no |  |
| `ad1` | array of date | date | no |  |
| `s2` | string | text | yes |  |
| `n2` | number | number | yes |  |
| `d2` | date | date | yes |  |
| `b2` | boolean |  | yes |  |
| `as2` | array of string | text | yes |  |
| `an2` | array of number | number | yes |  |
| `ad2` | array of date | date | yes |  |
| `s3` | string | text | yes |  |
| `n3` | number | number | yes |  |
| `d3` | date | date | yes |  |
| `b3` | boolean |  | yes |  |
| `as3` | array of string | text | yes |  |
| `an3` | array of number | number | yes |  |
| `ad3` | array of date | date | yes |  |
| `s4` | string | text | yes |  |
| `n4` | number | number | yes |  |
| `d4` | date | date | yes |  |
| `b4` | boolean |  | yes |  |
| `as4` | array of string | text | yes |  |
| `an4` | array of number | number | yes |  |
| `ad4` | array of date | date | yes |  |
| `s5` | string | text | yes |  |
| `n5` | number | number | yes |  |
| `d5` | date | date | yes |  |
| `b5` | boolean |  | yes |  |
| `as5` | array of string | text | yes |  |
| `an5` | array of number | number | yes |  |
| `ad5` | array of date | date | yes |  |
| `s6` | string | text | yes |  |
| `n6` | number | number | yes |  |
| `d6` | date | date | yes |  |
| `b6` | boolean |  | yes |  |
| `as6` | array of string | text | yes |  |
| `an6` | array of number | number | yes |  |
| `ad6` | array of date | date | yes |  |
| `s7` | string | text | yes |  |
| `n7` | number | number | yes |  |
| `d7` | date | date | yes |  |
| `b7` | boolean |  | yes |  |
| `as7` | array of string | text | yes |  |
| `an7` | array of number | number | yes |  |
| `ad7` | array of date | date | yes |  |
| `s8` | string | text | yes |  |
| `n8` | number | number | yes |  |
| `d8` | date | date | yes |  |
| `b8` | boolean |  | yes |  |
| `as8` | array of string | text | yes |  |
| `an8` | array of number | number | yes |  |
| `ad8` | array of date | date | yes |  |
| `s9` | string | text | yes |  |
| `n9` | number | number | yes |  |
| `d9` | date | date | yes |  |
| `b9` | boolean |  | yes |  |
| `as9` | array of string | text | yes |  |
| `an9` | array of number | number | yes |  |
| `ad9` | array of date | date | yes |  |
| `s10` | string | text | yes |  |
| `n10` | number | number | yes |  |
| `d10` | date | date | yes |  |
| `b10` | boolean |  | yes |  |
| `as10` | array of string | text | yes |  |
| `an10` | array of number | number | yes |  |
| `ad10` | array of date | date | yes |  |
| `s11` | string | text | yes |  |
| `n11` | number | number | yes |  |
| `d11` | date | date | yes |  |
| `b11` | boolean |  | yes |  |
| `as11` | array of string | text | yes |  |
| `an11` | array of number | number | yes |  |
| `ad11` | array of date | date | yes |  |
| `s12` | string | text | yes |  |
| `n12` | number | number | yes |  |
| `d12` | date | date | yes |  |
| `b12` | boolean |  | yes |  |
| `as12` | array of string | text | yes |  |
| `an12` | array of number | number | yes |  |
| `ad12` | array of date | date | yes |  |
| `s13` | string | text | yes |  |
| `n13` | number | number | yes |  |
| `d13` | date | date | yes |  |
| `b13` | boolean |  | yes |  |
| `as13` | array of string | text | yes |  |
| `an13` | array of number | number | yes |  |
| `ad13` | array of date | date | yes |  |
| `s14` | string | text | yes |  |
| `n14` | number | number | yes |  |
| `d14` | date | date | yes |  |
| `b14` | boolean |  | yes |  |
| `as14` | array of string | text | yes |  |
| `an14` | array of number | number | yes |  |
| `ad14` | array of date | date | yes |  |
| `s15` | string | text | yes |  |
| `n15` | number | number | yes |  |
| `d15` | date | date | yes |  |
| `b15` | boolean |  | yes |  |
| `as15` | array of string | text | yes |  |
| `an15` | array of number | number | yes |  |
| `ad15` | array of date | date | yes |  |
| `s16` | string | text | yes |  |
| `n16` | number | number | yes |  |
| `d16` | date | date | yes |  |
| `b16` | boolean |  | yes |  |
| `as16` | array of string | text | yes |  |
| `an16` | array of number | number | yes |  |
| `ad16` | array of date | date | yes |  |
| `s17` | string | text | yes |  |
| `n17` | number | number | yes |  |
| `d17` | date | date | yes |  |
| `b17` | boolean |  | yes |  |
| `as17` | array of string | text | yes |  |
| `an17` | array of number | number | yes |  |
| `ad17` | array of date | date | yes |  |
| `s18` | string | text | yes |  |
| `n18` | number | number | yes |  |
| `d18` | date | date | yes |  |
| `b18` | boolean |  | yes |  |
| `as18` | array of string | text | yes |  |
| `an18` | array of number | number | yes |  |
| `ad18` | array of date | date | yes |  |
| `s19` | string | text | yes |  |
| `n19` | number | number | yes |  |
| `d19` | date | date | yes |  |
| `b19` | boolean |  | yes |  |
| `as19` | array of string | text | yes |  |
| `an19` | array of number | number | yes |  |
| `ad19` | array of date | date | yes |  |
| `s20` | string | text | yes |  |
| `n20` | number | number | yes |  |
| `d20` | date | date | yes |  |
| `b20` | boolean |  | yes |  |
| `as20` | array of string | text | yes |  |
| `an20` | array of number | number | yes |  |
| `ad20` | array of date | date | yes |  |
| `s21` | string | text | yes |  |
| `n21` | number | number | yes |  |
| `d21` | date | date | yes |  |
| `b21` | boolean |  | yes |  |
| `as21` | array of string | text | yes |  |
| `an21` | array of number | number | yes |  |
| `ad21` | array of date | date | yes |  |
| `s22` | string | text | yes |  |
| `n22` | number | number | yes |  |
| `d22` | date | date | yes |  |
| `b22` | boolean |  | yes |  |
| `as22` | array of string | text | yes |  |
| `an22` | array of number | number | yes |  |
| `ad22` | array of date | date | yes |  |
| `s23` | string | text | yes |  |
| `n23` | number | number | yes |  |
| `d23` | date | date | yes |  |
| `b23` | boolean |  | yes |  |
| `as23` | array of string | text | yes |  |
| `an23` | array of number | number | yes |  |
| `ad23` | array of date | date | yes |  |
| `s24` | string | text | yes |  |
| `n24` | number | number | yes |  |
| `d24` | date | date | yes |  |
| `b24` | boolean |  | yes |  |
| `as24` | array of string | text | yes |  |
| `an24` | array of number | number | yes |  |
| `ad24` | array of date | date | yes |  |
| `s25` | string | text | yes |  |
| `n25` | number | number | yes |  |
| `d25` | date | date | yes |  |
| `b25` | boolean |  | yes |  |
| `as25` | array of string | text | yes |  |
| `an25` | array of number | number | yes |  |
| `ad25` | array of date | date | yes |  |
| `s26` | string | text | yes |  |
| `n26` | number | number | yes |  |
| `d26` | date | date | yes |  |
| `b26` | boolean |  | yes |  |
| `as26` | array of string | text | yes |  |
| `an26` | array of number | number | yes |  |
| `ad26` | array of date | date | yes |  |
| `s27` | string | text | yes |  |
| `n27` | number | number | yes |  |
| `d27` | date | date | yes |  |
| `b27` | boolean |  | yes |  |
| `as27` | array of string | text | yes |  |
| `an27` | array of number | number | yes |  |
| `ad27` | array of date | date | yes |  |
| `s28` | string | text | yes |  |
| `n28` | number | number | yes |  |
| `d28` | date | date | yes |  |
| `b28` | boolean |  | yes |  |
| `as28` | array of string | text | yes |  |
| `an28` | array of number | number | yes |  |
| `ad28` | array of date | date | yes |  |
| `s29` | string | text | yes |  |
| `n29` | number | number | yes |  |
| `d29` | date | date | yes |  |
| `b29` | boolean |  | yes |  |
| `as29` | array of string | text | yes |  |
| `an29` | array of number | number | yes |  |
| `ad29` | array of date | date | yes |  |
| `s30` | string | text | yes |  |
| `n30` | number | number | yes |  |
| `d30` | date | date | yes |  |
| `b30` | boolean |  | yes |  |
| `as30` | array of string | text | yes |  |
| `an30` | array of number | number | yes |  |
| `ad30` | array of date | date | yes |  |
| `s31` | string | text | yes |  |
| `n31` | number | number | yes |  |
| `d31` | date | date | yes |  |
| `b31` | boolean |  | yes |  |
| `as31` | array of string | text | yes |  |
| `an31` | array of number | number | yes |  |
| `ad31` | array of date | date | yes |  |
| `s32` | string | text | yes |  |
| `n32` | number | number | yes |  |
| `d32` | date | date | yes |  |
| `b32` | boolean |  | yes |  |
| `as32` | array of string | text | yes |  |
| `an32` | array of number | number | yes |  |
| `ad32` | array of date | date | yes |  |
| `s33` | string | text | yes |  |
| `n33` | number | number | yes |  |
| `d33` | date | date | yes |  |
| `b33` | boolean |  | yes |  |
| `as33` | array of string | text | yes |  |
| `an33` | array of number | number | yes |  |
| `ad33` | array of date | date | yes |  |
| `s34` | string | text | yes |  |
| `n34` | number | number | yes |  |
| `d34` | date | date | yes |  |
| `b34` | boolean |  | yes |  |
| `as34` | array of string | text | yes |  |
| `an34` | array of number | number | yes |  |
| `ad34` | array of date | date | yes |  |
| `items` | array |  | yes |  |
| `items[].id` | string | text | yes |  |
| `items[].amount` | number | number | no |  |
| `levels` | array of number | number | yes |  |
| `tags` | array of string | text | yes |  |
