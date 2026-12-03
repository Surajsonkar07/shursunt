import type { ExpertAnalysis } from "./expert";
import type { RuleCheckReport } from "./ruleChecks";

export interface HinglishEntry {
    title: string;
    meaning: string;
    buyHint: string;
    sellHint: string;
}

/** Hinglish meanings for all 20 Trader-desk checks (matched by concept.id). */
export const CONCEPT_HINGLISH: Record<string, HinglishEntry> = {
    "ema-stack": {
        title: "EMA 9 / 21 / 50 / 200 Stack",
        meaning: "Short aur long moving averages ka order batata hai ki overall trend up hai, down hai, ya sideways.",
        buyHint: "Price > 9 > 21 > 50 > 200 ho toh strong uptrend — dip par BUY safe hota hai.",
        sellHint: "Price sabhi EMAs ke niche ho toh sellers control mein hain — BUY avoid karein.",
    },
    "ema-cross": {
        title: "EMA 9 × 21 Crossover",
        meaning: "Fast EMA 9 aur EMA 21 ka cross short-term trend badalne ka sabse pehla signal deta hai.",
        buyHint: "9 jab 21 ko niche se upar kaate aur candle close ho, tab pullback par BUY dekhein.",
        sellHint: "9 jab 21 ko upar se niche kaate, toh long se exit karein ya SELL sochen.",
    },
    "ema-200": {
        title: "Price vs EMA 200",
        meaning: "200 EMA bada institutional trend line hota hai — iske upar bull zone, niche bear zone.",
        buyHint: "Price EMA 200 ke upar hold kare toh sirf BUY side ke setups zyada chalte hain.",
        sellHint: "EMA 200 ke niche har bounce resistance par atak sakta hai.",
    },
    "ema50-slope": {
        title: "EMA 50 Slope (Raftaar)",
        meaning: "50 EMA upar jhuk raha hai ya niche — yeh batata hai medium-term trend mein jaan hai ya flat hai.",
        buyHint: "Rising 50 EMA matlab medium trend positive hai.",
        sellHint: "Flat 50 EMA mein breakout aksar fail hote hain; falling 50 EMA bearish hota hai.",
    },
    supertrend: {
        title: "Supertrend (10, 3)",
        meaning: "ATR based trailing trend line — yeh price ke saath-saath stop-loss aur trend direction dikhata hai.",
        buyHint: "Green / Long mode mein jab tak candle line ke upar close ho, hold ya BUY karein.",
        sellHint: "Red / Short mode ya line ke niche close hote hi trend tuta maan kar exit karein.",
    },
    ichimoku: {
        title: "Ichimoku Cloud",
        meaning: "Cloud aane wale support aur resistance ka zone dikhata hai; cloud ke andar market confuse rehta hai.",
        buyHint: "Price cloud ke upar aur Tenkan > Kijun ho toh clean bullish momentum.",
        sellHint: "Cloud ke andar trade avoid karein; cloud ke niche supply zone rehta hai.",
    },
    adx: {
        title: "ADX & +DI / −DI (Trend Power)",
        meaning: "ADX batata hai trend strong hai ya market sideways/choppy hai (direction +DI/−DI se dikhti hai).",
        buyHint: "ADX > 25 aur +DI > −DI matlab buyers strong trend chala rahe hain.",
        sellHint: "ADX < 18–20 matlab sideways/choppy market — yahan fake signals zyada aate hain, trade na karein.",
    },
    rsi: {
        title: "RSI 14 (Momentum Meter)",
        meaning: "0–100 scale par buying/selling pressure mapta hai. 55–70 bullish zone, 30–45 bearish zone.",
        buyHint: "RSI 55+ ho aur 78 ke niche ho toh healthy uptrend; 78+ par chase na karein, dip ka wait karein.",
        sellHint: "RSI 45 ke niche kamzori; 25 ke niche oversold bounce aa sakta hai isliye bottom par short risky hota hai.",
    },
    macd: {
        title: "MACD (12, 26, 9)",
        meaning: "Trend momentum ki speed aur shift dikhata hai — histogram badhna matlab move tez ho raha hai.",
        buyHint: "MACD signal ke upar aur histogram green/badhta hua ho toh BUY confirmation.",
        sellHint: "Histogram chhota hone lage ya negative cross ho toh profit book/exit karein.",
    },
    "stoch-rsi": {
        title: "Stochastic RSI (Entry Timing)",
        meaning: "Fast oscillator jo batata hai pullback khatam hokar naya swing kab shuru ho raha hai.",
        buyHint: "K < 20 se upar turn kare aur K > D ho toh dip par entry timing acchi milti hai.",
        sellHint: "K > 80 se niche mudne lage (K < D) toh partial profit book karne ka time.",
    },
    divergence: {
        title: "RSI Divergence (Early Warning)",
        meaning: "Jab price aur RSI ulta chalein — yeh batata hai ki current move ki taqat andar se khatam ho rahi hai.",
        buyHint: "Bullish divergence (price lower low, RSI higher low) matlab selling thak rahi hai.",
        sellHint: "Bearish divergence (price higher high, RSI lower high) dikhe toh naya BUY rokein aur trailing SL tight karein.",
    },
    bollinger: {
        title: "Bollinger Bands & Squeeze",
        meaning: "Volatility bands — jab bands bahut sikud (Squeeze) jayein, tab bada move aane wala hota hai.",
        buyHint: "Squeeze ke baad upar volume ke saath breakout aaye tabhi BUY karein; pehle guess na karein.",
        sellHint: "Sideways market mein upper band ke upar stretched price aksar wapas mid-band aata hai.",
    },
    volume: {
        title: "Volume Confirmation",
        meaning: "Bina volume ka move kamzor hota hai; high volume dikhata hai ki bade players participate kar rahe hain.",
        buyHint: "Green candle + average se 1.2×+ volume = asli buying.",
        sellHint: "Thin volume (< 0.7×) par breakout fake ho sakta hai — chhoti size rakhein ya wait karein.",
    },
    obv: {
        title: "OBV (On-Balance Volume)",
        meaning: "Cumulative volume flow — batata hai smart money quietly accumulate (jama) kar raha hai ya distribute (bech) raha hai.",
        buyHint: "OBV apne 20-EMA ke upar aur rising ho toh uptrend healthy hai.",
        sellHint: "Price upar/flat rahe par OBV gire toh andar se distribution ho raha hai — savdhan rahein.",
    },
    vwap: {
        title: "20-Bar VWAP",
        meaning: "Volume-weighted average price — recent buyers ki average khareed keemat.",
        buyHint: "Price VWAP ke upar ho toh recent buyers profit mein hain aur dips defend karte hain.",
        sellHint: "VWAP ke niche trapped buyers har bounce par apna maal bech kar nikalte hain.",
    },
    structure: {
        title: "Market Structure (HH/HL vs LH/LL)",
        meaning: "Higher High + Higher Low = uptrend; Lower High + Lower Low = downtrend.",
        buyHint: "Last Higher Low tutne na paye — wahi aapka natural structural stop zone hota hai.",
        sellHint: "Lower Highs aur Lower Lows mein trend jab tak reverse na ho, BUY risky rehta hai.",
    },
    breakout: {
        title: "20-Bar Breakout / Breakdown",
        meaning: "Pichli 20 candles ka high/low tutna batata hai ki naya momentum leg shuru hua hai ya range mein atka hai.",
        buyHint: "20-bar high ke upar volume ke saath close = strong breakout entry.",
        sellHint: "20-bar low ke niche close = breakdown; long positions close karein.",
    },
    levels: {
        title: "Support & Resistance",
        meaning: "Support wo floor hai jahan pehle buyers aaye; Resistance wo ceiling hai jahan sellers aaye.",
        buyHint: "Support ke paas BUY karne par stop-loss chhota aur target bada milta hai.",
        sellHint: "Resistance ke bilkul paas BUY karne se bachein — upar jagah kam aur SL door hota hai.",
    },
    fibonacci: {
        title: "Fibonacci Retracement (38%–62%)",
        meaning: "Strong move ke baad aksar price 38.2% se 61.8% pullback par wapas trend pakadta hai.",
        buyHint: "Up-leg ke 38–62% zone mein pullback trend traders ke liye best reload zone hota hai.",
        sellHint: "78.6% se zyada wapas gir jaye toh pichla move fail maana jata hai.",
    },
    candles: {
        title: "Signal Candlestick Pattern",
        meaning: "Last 1–3 candles ka shape (Hammer, Engulfing, Morning/Evening Star) immediate buyer/seller reaction dikhata hai.",
        buyHint: "Support par Hammer, Bullish Engulfing, ya Morning Star clean entry trigger deta hai.",
        sellHint: "Resistance par Shooting Star ya Bearish Engulfing profit booking/exit signal deta hai.",
    },
};

/** Hinglish meanings for SignalReport technical indicators & 8 ML models. */
export const SIGNAL_INDICATOR_HINGLISH: Record<string, string> = {
    rsi14: "RSI 14: 55–70 bullish strength, 75+ overbought (dip ka wait), 30 ke niche oversold.",
    macd_histogram: "MACD Hist: Positive aur badhta histogram = upar ki speed tez; negative = neeche ka pressure.",
    adx: "ADX: 25+ matlab strong trend; 20 ke niche market choppy/sideways hota hai (avoid karein).",
    bb_position: "Bollinger %B: 0.5–0.9 bullish half; >1.0 over-stretched; <0.0 oversold stretch.",
    vwap_deviation: "VWAP Dev: Positive matlab price recent average buy price ke upar hai (buyers profit mein).",
    volume_ratio: "Vol / Avg: 1.2×+ matlab strong participation; <0.7× matlab kamzor/unconfirmed move.",
    supertrend_direction: "Supertrend: Up matlab trailing support hold ho raha hai; Down matlab sellers control mein.",
    ichimoku_signal: "Ichimoku: Bullish matlab price cloud ke upar; Bearish matlab cloud overhead resistance hai.",
};

export const MODEL_VOTE_HINGLISH: Record<string, string> = {
    technical_ensemble: "30+ indicators ka weighted score (trend, momentum, volatility).",
    random_forest: "Gradient-boosted trees jo historical feature patterns par direction vote karti hain.",
    lstm: "Sequence model jo pichli candles ke price sequence ki chal padhta hai.",
    support_resistance: "Swing highs/lows ke paas bounce ya breakdown check karta hai.",
    volume_profile: "Volume spikes aur OBV divergence se institutional flow check karta hai.",
    sentiment: "Moneycontrol aur Economic Times ki taza news ka tone (+ ya −) padhta hai.",
    cnn_pattern: "Chart pattern CNN jo price geometry (double bottom/top, flags) dekhta hai.",
    python_visual: "Python LSTM + XGBoost + OpenCV visual chart engine (jab server online ho).",
};

/** Hinglish meanings for the 6 Overview Rule Checker gates. */
export const RULE_GATE_HINGLISH: Record<string, string> = {
    "chart-consensus": "20 technical checks ka total score kam se kam ±18 hona chahiye — warna signal weak hai.",
    "higher-tf": "Chhote chart par tabhi trade karein jab bada timeframe (1H/4H/1D/1W) saath de.",
    leaders: "Crypto mein BTC/ETH aur NSE mein NIFTY/BANK ke khilaf trade karne par fail chance badh jata hai.",
    "veto-rules": "Agar market choppy (ADX < 18 + Squeeze) ho ya R:R kam ho, veto system aapko galat trade se bachata hai.",
    "risk-reward": "Har trade mein kam se kam 1.2R–1.5R reward hona chahiye stop-loss ke muqable.",
    "walk-forward": "Isi stock/coin ki pichli history par yeh score kitna sahi raha — honest historical check.",
};

export type SetupGrade = "HIGH" | "MEDIUM" | "WAIT";

export interface TradePlaybook {
    grade: SetupGrade;
    gradeLabel: string;
    actionHeadline: string;
    whenToEnter: string;
    whyReasons: string[];
    whenToExit: string[];
    accuracyNote: string;
}

/**
 * Generates an explicit Hinglish Entry, Why, and Exit playbook directly from
 * live ExpertAnalysis and RuleCheckReport numbers (never invents levels).
 */
export function buildTradePlaybook(
    a: ExpertAnalysis,
    report: RuleCheckReport,
    px: (v: number | null | undefined) => string,
): TradePlaybook {
    const isBuy = a.verdict === "BUY" || a.verdict === "STRONG BUY";
    const isSell = a.verdict === "SELL" || a.verdict === "STRONG SELL";
    const rr1 = a.plan.rr1 ?? 0;

    let grade: SetupGrade = "WAIT";
    if ((isBuy || isSell) && report.failed === 0 && report.passed >= 4 && rr1 >= 1.5) {
        grade = "HIGH";
    } else if ((isBuy || isSell) && report.failed === 0) {
        grade = "MEDIUM";
    }

    const gradeLabel =
        grade === "HIGH"
            ? "High-Alignment Setup (Sab rules saath hain)"
            : grade === "MEDIUM"
              ? "Moderate Setup (Chhoti position size rakhein)"
              : "Wait / No Trade (Risk-reward ya rules clear nahi hain)";

    const actionHeadline = isBuy
        ? `BUY / Long setup (${a.verdict} · ${a.confidence}% conviction)`
        : isSell
          ? `SELL / Short setup (${a.verdict} · ${a.confidence}% conviction)`
          : "HOLD — Abhi entry na lein, clear breakout/breakdown ka wait karein";

    const whenToEnter = (() => {
        if (isBuy && a.plan.side === "long") {
            const zone =
                px(a.plan.entryLow) === px(a.plan.entryHigh)
                    ? px(a.plan.entryHigh)
                    : `${px(a.plan.entryLow)} – ${px(a.plan.entryHigh)}`;
            return `${a.timeframe} candle close par ${zone} ke paas dip/pullback (EMA 9 ke kareeb) par BUY enter karein. Agar price bahut door bhag chuka ho toh chase mat karein.`;
        }
        if (isSell && a.plan.side === "short") {
            const zone =
                px(a.plan.entryLow) === px(a.plan.entryHigh)
                    ? px(a.plan.entryHigh)
                    : `${px(a.plan.entryLow)} – ${px(a.plan.entryHigh)}`;
            return `${a.timeframe} candle close par ${zone} ke bounce (EMA 9 resistance) par SELL/Exit karein. Girte market mein neeche chase na karein.`;
        }
        const up = a.plan.breakoutAbove ? `${px(a.plan.breakoutAbove)} ke upar volume ke saath ${a.timeframe} close` : "upward breakout";
        const dn = a.plan.breakdownBelow ? `${px(a.plan.breakdownBelow)} ke niche ${a.timeframe} close` : "downward breakdown";
        return `Abhi market mixed/choppy hai. Naya BUY tabhi lein jab ${up} ho; SELL/exit jab ${dn} ho.`;
    })();

    const targetSign = isSell ? -1 : 1;
    const topConcepts = [...a.concepts]
        .filter((c) => (isBuy || isSell ? Math.sign(c.score) === targetSign && Math.abs(c.score) >= 0.35 : Math.abs(c.score) < 0.35))
        .sort((x, y) => Math.abs(y.weight * y.score) - Math.abs(x.weight * x.score))
        .slice(0, 3);

    const whyReasons: string[] = [];
    for (const c of topConcepts) {
        const g = CONCEPT_HINGLISH[c.id];
        whyReasons.push(`${c.name} (${c.reading}): ${g ? g.meaning : c.note}`);
    }
    const higher = a.timeframes.filter((t) => !t.primary);
    if (higher.length) {
        whyReasons.push(
            `Higher timeframes (${higher.map((h) => `${h.timeframe}: ${h.label}`).join(", ")}): ${
                isBuy || isSell ? "bada trend direction confirm ya test kar raha hai." : "alag-alag direction mein hone se clear edge nahi mil raha."
            }`,
        );
    }
    if (a.adjustments.length) {
        whyReasons.push(`Veto alert: ${a.adjustments[0]}`);
    }
    if (whyReasons.length === 0) {
        whyReasons.push("Indicators neutral range mein hain — bina confirmation ke trade lena low-probability hoga.");
    }

    const whenToExit: string[] = [];
    if (a.plan.side !== "none" && a.plan.stop != null) {
        whenToExit.push(
            `Stop-Loss (Hard Exit): Agar ${a.timeframe} candle ${px(a.plan.stop)} ke ${a.plan.side === "long" ? "niche" : "upar"} close ho jaye, bina soche turant exit karein (${a.plan.riskPct?.toFixed(1) ?? "—"}% risk).`,
        );
        if (a.plan.target1 != null) {
            whenToExit.push(
                `Target 1 (50% Book): ${px(a.plan.target1)} (${a.plan.rr1?.toFixed(1) ?? "1.5"}R) par aadha profit book karein aur baaki ka stop-loss apni entry price par laayein (risk-free).`,
            );
        }
        if (a.plan.target2 != null) {
            whenToExit.push(
                `Target 2 (Full Exit): ${px(a.plan.target2)} (${a.plan.rr2?.toFixed(1) ?? "3.0"}R) par remaining position exit karein ya EMA 9 ke saath trail karein.`,
            );
        }
        whenToExit.push(
            `Early Warning Exit: Agar EMA 9 ulta EMA 21 ko cross kare, RSI ${a.plan.side === "long" ? "45 ke niche" : "55 ke upar"} aaye, ya ADX 20 se niche gire toh target se pehle hi exit kar lein.`,
        );
    } else {
        whenToExit.push("Position na hone par capital bachana hi best decision hai — choppy market mein stop-loss baar-baar hit hote hain.");
        if (a.plan.breakdownBelow != null) {
            whenToExit.push(`Agar pehle se holding hai toh ${px(a.plan.breakdownBelow)} ke niche ${a.timeframe} close par risk kam/exit karein.`);
        }
        whenToExit.push("Jab ADX 25 ke upar nikle aur 4+ rule gates pass hon, tabhi fresh setup lein.");
    }

    const bt = a.backtest;
    const hit = isSell ? bt.shortHitRate : bt.longHitRate;
    const base = bt.baselineUpRate == null ? null : isSell ? 100 - bt.baselineUpRate : bt.baselineUpRate;
    const samples = isSell ? bt.shortSignals : bt.longSignals;
    const accuracyNote =
        hit != null && base != null && samples >= 10
            ? `Pichli ${bt.barsTested} candles mein is score ke ${samples} signals ka hit rate ${hit.toFixed(0)}% raha (normal ${base.toFixed(0)}% baseline ke muqable). Har idea par max 1% capital risk rakhein — koi bhi indicator 100% guaranteed nahi hota.`
            : `Har trade par sirf 1% capital risk rakhein aur stop-loss distance se quantity decide karein. Yeh rule-based technical analysis hai, guaranteed tip nahi.`;

    return {
        grade,
        gradeLabel,
        actionHeadline,
        whenToEnter,
        whyReasons,
        whenToExit,
        accuracyNote,
    };
}
