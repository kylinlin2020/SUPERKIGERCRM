# Server fonts

`NotoSansSC-Regular.ttf` is Noto Sans SC Regular (weight 400) and
`NotoSansSC-SemiBold.ttf` its SemiBold (weight 600), the CJK fonts the sales
document PDF embeds (`server/providers/crm/sales-document-pdf.ts`): the
regular for its text, the semibold for what it sets in bold (the seller's
name, a grand total, a status watermark). Both were taken from the
`@expo-google-fonts/noto-sans-sc` npm package (version 0.4.4, files
`400Regular/NotoSansSC_400Regular.ttf` and
`600SemiBold/NotoSansSC_600SemiBold.ttf`). Noto Sans SC is copyright
2014-2021 Adobe, with Reserved Font Name 'Source', and distributed under the
SIL Open Font License 1.1.

`NotoSansKR-Regular.ttf` and `NotoSansKR-SemiBold.ttf` are Noto Sans KR in
the same two weights, from `@expo-google-fonts/noto-sans-kr` (version 0.4.4,
`400Regular/NotoSansKR_400Regular.ttf` and
`600SemiBold/NotoSansKR_600SemiBold.ttf`). Noto Sans SC has no Hangul, so a
document printed in Korean (`ko-KR`) embeds Noto Sans KR instead; every
other language uses Noto Sans SC. Noto Sans KR is likewise copyright
2014-2021 Adobe with Reserved Font Name 'Source', under the same license.

`OFL.txt` is that license, as both packages ship it (the same text for
both fonts). Under its terms the fonts may be bundled, embedded and
redistributed as part of this application, but not sold on their own, and a
modified version may not use the reserved name.

`pnpm build` copies this directory into `dist/server/assets/fonts`
(`scripts/utils/copy-server-assets.mjs`). A deployment may set
`CRM_PDF_FONT` to another font file to use that instead for every language,
and `CRM_PDF_FONT_BOLD` for the file bold text uses (without it, bold falls
back to the regular font). Without a regular font, the PDF fails with a
message naming both, rather than printing empty boxes.
