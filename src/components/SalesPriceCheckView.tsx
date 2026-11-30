import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  type PricingSettings,
  computeBreakdown,
  ETSY_FEE_PCT,
  SHIPPING_OPTIONS,
  type ShippingType,
} from "@/lib/pricing";
import { fmtDual } from "@/lib/currency";

type Cur = "usd" | "inr";

interface Form {
  name: string;
  cost: string;
  costCur: Cur;
  price: string;
  priceCur: Cur;
  adsMode: "none" | "saved" | "custom";
  adsCustom: string;
  shippingType: ShippingType;
}

const EMPTY: Form = {
  name: "",
  cost: "",
  costCur: "usd",
  price: "",
  priceCur: "usd",
  adsMode: "saved",
  adsCustom: "",
  shippingType: "single",
};

const num = (v: string) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};

function CurrencyToggle({ value, onChange }: { value: Cur; onChange: (c: Cur) => void }) {
  return (
    <div className="flex shrink-0 overflow-hidden rounded-md border border-border">
      {(["usd", "inr"] as Cur[]).map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          className={`h-11 w-10 text-sm font-semibold transition-colors ${
            value === c ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted"
          }`}
        >
          {c === "usd" ? "$" : "₹"}
        </button>
      ))}
    </div>
  );
}

export function SalesPriceCheckView({ settings }: { settings: PricingSettings }) {
  const [form, setForm] = useState<Form>(EMPTY);

  const rate = settings.usdInrRate > 0 ? settings.usdInrRate : 1;
  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });
  const toUsd = (v: string, cur: Cur) => (cur === "inr" ? num(v) / rate : num(v));

  /** Entered values converted to USD. */
  const live = useMemo(
    () => ({ S: toUsd(form.price, form.priceCur), cost: toUsd(form.cost, form.costCur) }),
    [form, rate],
  );

  const adsPct = Math.max(
    0,
    form.adsMode === "none" ? 0 : form.adsMode === "custom" ? num(form.adsCustom) : settings.adsSpend,
  );
  const adsTooHigh = ETSY_FEE_PCT + adsPct >= 100;

  let result = null;
  if (live.S > 0 && !adsTooHigh) {
    const bd = computeBreakdown(
      live.cost,
      live.S,
      { ...settings, shipping: SHIPPING_OPTIONS[form.shippingType].inr / rate },
      { adsPct },
    );
    result = {
      ...bd,
      totalCost: bd.productCost + bd.etsyFee + bd.adsSpend + bd.shipping,
      good: bd.netProfitPct >= settings.targetNetProfit - 1e-9,
    };
  }

  const shipping = SHIPPING_OPTIONS[form.shippingType];
  const lines: [string, string, boolean?][] = result
    ? [
        ["Selling Price", fmtDual(result.sellingPrice), true],
        ["Product Cost", fmtDual(result.productCost)],
        [`Etsy Fee (${ETSY_FEE_PCT}%)`, fmtDual(result.etsyFee)],
        ...(adsPct > 0 ? ([[`Ads Cost (${adsPct}%)`, fmtDual(result.adsSpend)]] as [string, string][]) : []),
        [`Shipping Charges (${shipping.label} ₹${shipping.inr.toLocaleString("en-IN")})`, fmtDual(result.shipping)],
        ["Total Cost", fmtDual(result.totalCost), true],
        ["Gross Profit", fmtDual(result.netProfit), true],
      ]
    : [];

  return (
    <div className="space-y-6 max-w-3xl">
      <Card className="shadow-soft border-border/60">
        <CardHeader>
          <CardTitle className="font-display text-xl">Sales Price Check</CardTitle>
          <p className="text-sm text-muted-foreground">
            Enter a real selling price and product cost in $ or ₹ — see the full money flow in both currencies using
            your saved Pricing Logic.
          </p>
        </CardHeader>
        <CardContent className="grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">Product Name</Label>
            <Input
              value={form.name}
              onChange={(e) => set({ name: e.target.value })}
              placeholder="e.g. 14KT LGD Solitaire Ring"
              className="h-11 mt-1.5"
            />
          </div>

          <div>
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">Product Cost</Label>
            <div className="mt-1.5 flex gap-2">
              <Input
                type="number"
                step="0.01"
                inputMode="decimal"
                value={form.cost}
                placeholder={form.costCur === "usd" ? "270" : "25000"}
                onChange={(e) => set({ cost: e.target.value })}
                className="h-11"
              />
              <CurrencyToggle value={form.costCur} onChange={(c) => set({ costCur: c })} />
            </div>
            <p className="mt-1 text-xs text-muted-foreground tabular-nums">{fmtDual(live.cost)}</p>
          </div>

          <div>
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">Selling Price</Label>
            <div className="mt-1.5 flex gap-2">
              <Input
                type="number"
                step="0.01"
                inputMode="decimal"
                value={form.price}
                placeholder={form.priceCur === "usd" ? "584" : "55480"}
                onChange={(e) => set({ price: e.target.value })}
                className="h-11"
              />
              <CurrencyToggle value={form.priceCur} onChange={(c) => set({ priceCur: c })} />
            </div>
            <p className="mt-1 text-xs text-muted-foreground tabular-nums">{fmtDual(live.S)}</p>
          </div>

          <div className="sm:col-span-2">
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">Shipping Charges</Label>
            <select
              value={form.shippingType}
              onChange={(e) => set({ shippingType: e.target.value as ShippingType })}
              className="mt-1.5 block h-11 w-full rounded-md border border-input bg-background px-2 text-sm sm:max-w-xs"
            >
              {Object.entries(SHIPPING_OPTIONS).map(([key, o]) => (
                <option key={key} value={key}>
                  {o.label} – ₹{o.inr.toLocaleString("en-IN")}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">Ads Spend</Label>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {(
                [
                  ["none", "No Ads"],
                  ["saved", `Yes — Saved (${settings.adsSpend}%)`],
                  ["custom", "Custom %"],
                ] as ["none" | "saved" | "custom", string][]
              ).map(([mode, label]) => (
                <Button
                  key={mode}
                  type="button"
                  variant={form.adsMode === mode ? "default" : "outline"}
                  className="h-10"
                  onClick={() => set({ adsMode: mode })}
                >
                  {label}
                </Button>
              ))}
              {form.adsMode === "custom" && (
                <Input
                  type="number"
                  step="0.01"
                  value={form.adsCustom}
                  placeholder="10"
                  onChange={(e) => set({ adsCustom: e.target.value })}
                  className="h-10 w-24 text-right"
                />
              )}
            </div>
          </div>
          {adsTooHigh && (
            <p className="sm:col-span-2 text-sm font-medium text-destructive">
              Etsy fee ({ETSY_FEE_PCT}%) + Ads must stay below 100%.
            </p>
          )}
          <div className="sm:col-span-2 flex gap-3">
            <Button variant="outline" className="h-12" onClick={() => setForm(EMPTY)}>
              Reset
            </Button>
          </div>
        </CardContent>
      </Card>

      {result && (
        <Card className="shadow-soft border-border/60">
          <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
            <CardTitle className="font-display text-xl">{form.name.trim() || "Breakdown"}</CardTitle>
            <Badge
              className={
                result.good
                  ? "bg-success text-white hover:bg-success"
                  : "bg-destructive text-white hover:bg-destructive"
              }
            >
              {result.good ? "GOOD PRICE" : "LOW PRICE"}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-1">
            {lines.map(([label, value, strong], i) => (
              <div
                key={`${label}-${i}`}
                className={`flex flex-wrap items-baseline justify-between gap-2 rounded-lg px-3 py-2 text-sm ${
                  strong ? "bg-muted font-semibold" : ""
                }`}
              >
                <span className="text-muted-foreground">{label}</span>
                <span className="tabular-nums text-foreground">{value}</span>
              </div>
            ))}
            <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg bg-primary/10 px-3 py-3 mt-2">
              <span className="font-semibold">Gross Margin %</span>
              <span className={`tabular-nums text-lg font-bold ${result.good ? "text-success" : "text-destructive"}`}>
                {result.netProfitPct.toFixed(2)}%
              </span>
            </div>
            <p className="px-3 pt-1 text-xs text-muted-foreground">
              Target margin: {settings.targetNetProfit}% · USD/INR {settings.usdInrRate}
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
