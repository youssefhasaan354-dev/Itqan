"use client";

import { CalculationMethod, Coordinates, PrayerTimes } from "adhan";
import { useMemo, useState } from "react";
import { Calendar, Compass, MapPin } from "lucide-react";

interface CityPreset {
  id: string;
  labelAr: string;
  lat: number;
  lng: number;
  timezone: string;
}

const PRESET_CITIES: CityPreset[] = [
  {
    id: "cairo",
    labelAr: "القاهرة — مصر",
    lat: 30.0444,
    lng: 31.2357,
    timezone: "Africa/Cairo",
  },
  {
    id: "alex",
    labelAr: "الإسكندرية — مصر",
    lat: 31.2001,
    lng: 29.9187,
    timezone: "Africa/Cairo",
  },
  {
    id: "giza",
    labelAr: "الجيزة — مصر",
    lat: 30.0131,
    lng: 31.2089,
    timezone: "Africa/Cairo",
  },
  {
    id: "mansoura",
    labelAr: "المنصورة — مصر",
    lat: 31.0409,
    lng: 31.3785,
    timezone: "Africa/Cairo",
  },
  {
    id: "aswan",
    labelAr: "أسوان — مصر",
    lat: 24.0889,
    lng: 32.8998,
    timezone: "Africa/Cairo",
  },
  {
    id: "makkah",
    labelAr: "مكة المكرمة",
    lat: 21.4225,
    lng: 39.8262,
    timezone: "Asia/Riyadh",
  },
  {
    id: "madinah",
    labelAr: "المدينة المنورة",
    lat: 24.4672,
    lng: 39.6111,
    timezone: "Asia/Riyadh",
  },
  {
    id: "riyadh",
    labelAr: "الرياض",
    lat: 24.7136,
    lng: 46.6753,
    timezone: "Asia/Riyadh",
  },
  {
    id: "amman",
    labelAr: "عمّان",
    lat: 31.9539,
    lng: 35.9106,
    timezone: "Asia/Amman",
  },
  {
    id: "dubai",
    labelAr: "دبي",
    lat: 25.2048,
    lng: 55.2708,
    timezone: "Asia/Dubai",
  },
  {
    id: "istanbul",
    labelAr: "إسطنبول",
    lat: 41.0082,
    lng: 28.9784,
    timezone: "Europe/Istanbul",
  },
];

type MethodId =
  "egyptian" | "umm_al_qura" | "mwl" | "karachi" | "dubai" | "isna";

function getCalculationParams(method: MethodId) {
  switch (method) {
    case "umm_al_qura":
      return CalculationMethod.UmmAlQura();
    case "mwl":
      return CalculationMethod.MuslimWorldLeague();
    case "karachi":
      return CalculationMethod.Karachi();
    case "dubai":
      return CalculationMethod.Dubai();
    case "isna":
      return CalculationMethod.NorthAmerica();
    case "egyptian":
    default:
      return CalculationMethod.Egyptian();
  }
}

export function PrayerTimesClient() {
  const [cityId, setCityId] = useState("cairo");
  const [method, setMethod] = useState<MethodId>("egyptian");
  const [gpsCoords, setGpsCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [geoMsg, setGeoMsg] = useState<string | null>(null);

  const selectedCity =
    PRESET_CITIES.find((c) => c.id === cityId) ?? PRESET_CITIES[0]!;

  const { times, hijriText, gregorianText, timezone } = useMemo(() => {
    const now = new Date();
    const coords = gpsCoords
      ? new Coordinates(gpsCoords.lat, gpsCoords.lng)
      : new Coordinates(selectedCity.lat, selectedCity.lng);
    const params = getCalculationParams(method);
    const computed = new PrayerTimes(coords, now, params);
    const tz = gpsCoords
      ? Intl.DateTimeFormat().resolvedOptions().timeZone
      : selectedCity.timezone;

    const hijri = new Intl.DateTimeFormat("ar-EG-u-ca-islamic-umalqura", {
      timeZone: tz,
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(now);

    const greg = new Intl.DateTimeFormat("ar-EG", {
      timeZone: tz,
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(now);

    const fmt = (d: Date) =>
      new Intl.DateTimeFormat("ar-EG", {
        timeZone: tz,
        hour: "2-digit",
        minute: "2-digit",
      }).format(d);

    return {
      timezone: tz,
      hijriText: hijri,
      gregorianText: greg,
      times: [
        { label: "الفجر", value: fmt(computed.fajr) },
        { label: "الشروق", value: fmt(computed.sunrise) },
        { label: "الظهر", value: fmt(computed.dhuhr) },
        { label: "العصر", value: fmt(computed.asr) },
        { label: "المغرب", value: fmt(computed.maghrib) },
        { label: "العشاء", value: fmt(computed.isha) },
      ],
    };
  }, [gpsCoords, method, selectedCity]);

  const handleUseLocation = () => {
    if (!navigator.geolocation) {
      setGeoMsg("المتصفح لا يدعم تحديد الموقع.");
      return;
    }
    setGeoMsg("جارٍ تحديد الموقع محلياً (لن يُرسَل أو يُخزَّن على الخادم)...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setGeoMsg("تم تحديث المواقيت من موقعك الحالي محلياً فقط دون تخزينه.");
      },
      () => {
        setGeoMsg("لم يُمنح إذن الموقع؛ تم الإبقاء على المدينة المختارة.");
      },
      { timeout: 8000 }
    );
  };

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 text-center shadow-sm">
        <div className="flex items-center justify-center gap-2 text-xs font-semibold text-[var(--accent-gold)]">
          <Calendar className="h-4 w-4" />
          <span>التاريخ الهجري والميلادي ({timezone})</span>
        </div>
        <p className="font-display mt-2 text-2xl font-bold text-[var(--text-primary)]">
          {hijriText}
        </p>
        <p className="mt-1 text-xs text-[var(--text-muted)]">{gregorianText}</p>
      </div>

      <div className="grid gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-xs sm:grid-cols-3">
        <label className="space-y-1 font-medium">
          <span>المدينة</span>
          <select
            value={cityId}
            onChange={(e) => {
              setGpsCoords(null);
              setGeoMsg(null);
              setCityId(e.target.value);
            }}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          >
            {PRESET_CITIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.labelAr}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 font-medium">
          <span>طريقة الحساب</span>
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value as MethodId)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          >
            <option value="egyptian">الهيئة المصرية العامة للمساحة</option>
            <option value="umm_al_qura">أم القرى (مكة المكرمة)</option>
            <option value="mwl">رابطة العالم الإسلامي</option>
            <option value="karachi">جامعة كراتشي</option>
            <option value="dubai">دبي</option>
            <option value="isna">أمريكا الشمالية (ISNA)</option>
          </select>
        </label>

        <div className="flex items-end">
          <button
            type="button"
            onClick={handleUseLocation}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-gold)] px-3 py-2 font-semibold text-[var(--accent-gold)]"
          >
            <MapPin className="h-3.5 w-3.5" />
            <span>استخدام موقعي (اختياري)</span>
          </button>
        </div>
        {geoMsg && (
          <p className="text-[11px] text-[var(--text-muted)] sm:col-span-3">
            {geoMsg}
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {times.map((t) => (
          <div
            key={t.label}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-center"
          >
            <p className="text-xs font-medium text-[var(--text-muted)]">
              {t.label}
            </p>
            <p className="font-display mt-2 text-lg font-bold text-[var(--text-primary)]">
              {t.value}
            </p>
          </div>
        ))}
      </div>

      <div className="flex items-start gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-4 text-xs leading-relaxed text-[var(--text-muted)]">
        <Compass className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-gold)]" />
        <span>
          <strong>تنبيه:</strong> تُحسَب هذه المواقيت محلياً على جهازك دون إرسال أو
          تخزين موقعك الجغرافي، وهي حسابية تقريبية وقد تختلف بدقائق قليلة عن
          أذان المسجد المحلي في منطقتك.
        </span>
      </div>
    </div>
  );
}
