import type { TajweedRule } from "./tajweed-parser";

export interface TajweedLegendItem {
  id: string;
  labelAr: string;
  descriptionAr: string;
  cssClass: string;
  rules: readonly TajweedRule[];
}

export const TAJWEED_LEGEND_ITEMS: readonly TajweedLegendItem[] = [
  {
    id: "ghunnah",
    labelAr: "غنة",
    descriptionAr:
      "صوت لذيذ يخرج من الخيشوم بمقدار حركتين (النون والميم المشددتان).",
    cssClass: "tajweed-ghunnah",
    rules: ["ghunnah"],
  },
  {
    id: "qalqalah",
    labelAr: "قلقلة",
    descriptionAr: "اضطراب الحرف عند النطق به ساكناً في حروف (قطب جد).",
    cssClass: "tajweed-qalqalah",
    rules: ["qalqalah"],
  },
  {
    id: "madd",
    labelAr: "مدود",
    descriptionAr: "إطالة الصوت بالمد الطبيعي أو الجائز أو الواجب أو اللازم.",
    cssClass: "tajweed-madda_obligatory",
    rules: [
      "madda_normal",
      "madda_permissible",
      "madda_obligatory",
      "madda_necessary",
    ],
  },
  {
    id: "ikhafa_iqlab",
    labelAr: "إخفاء / إقلاب",
    descriptionAr:
      "نطق النون الساكنة أو التنوين بحالة متوسطة مع الغنة أو قلبها ميماً.",
    cssClass: "tajweed-ikhafa",
    rules: ["ikhafa", "ikhafa_shafawi", "iqlab"],
  },
  {
    id: "idgham",
    labelAr: "إدغام",
    descriptionAr: "دمج حرف ساكن في حرف متحرك يليه (بغنة أو بغير غنة).",
    cssClass: "tajweed-idgham_ghunnah",
    rules: [
      "idgham_ghunnah",
      "idgham_wo_ghunnah",
      "idgham_shafawi",
      "idgham_mutajanisayn",
      "idgham_mutaqaribayn",
    ],
  },
  {
    id: "silent_wasl",
    labelAr: "همزة وصل / لام شمسية / لا يُنطق",
    descriptionAr: "حروف تكتب ولا يُلفظ بها وصلاً كهمزة الوصل واللام الشمسية.",
    cssClass: "tajweed-ham_wasl",
    rules: ["ham_wasl", "laam_shamsiyah", "slnt"],
  },
];

export const TAJWEED_RULE_LABELS: Record<TajweedRule, string> = {
  ham_wasl: "همزة وصل",
  laam_shamsiyah: "لام شمسية",
  madda_normal: "مد طبيعي",
  madda_permissible: "مد جائز منفصل",
  madda_obligatory: "مد واجب متصل",
  madda_necessary: "مد لازم",
  qalqalah: "قلقلة",
  ikhafa: "إخفاء حقيقي",
  ikhafa_shafawi: "إخفاء شفوي",
  idgham_ghunnah: "إدغام بغنة",
  idgham_wo_ghunnah: "إدغام بغير غنة",
  idgham_shafawi: "إدغام شفوي",
  idgham_mutajanisayn: "إدغام متجانسين",
  idgham_mutaqaribayn: "إدغام متقاربين",
  iqlab: "إقلاب",
  ghunnah: "غنة",
  slnt: "حرف لا يُنطق",
  end: "رأس آية",
};
