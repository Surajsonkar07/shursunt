export interface IPOSubscription {
    qib: number;
    nii: number;
    retail: number;
    total: number;
}

export interface IPOData {
    company_name: string;
    issue_price: number;
    listing_price_est?: number;
    subscription?: IPOSubscription;
    gmp?: number; // Grey Market Premium in ₹
    status: string;
    issue_size_cr?: number;
    is_sme?: boolean;
}

export interface IPOPredictionResult {
    gain_percent: number;
    sentiment: "BULLISH_AGGRESSIVE" | "BULLISH" | "NEUTRAL" | "BEARISH" | "STABLE" | "AWAITING_DATA";
    confidence: number;
    est_listing_price: number;
    model_version: string;
    breakdown: {
        qibScore: number;       // 0 - 100 score of QIB institutional demand
        gmpScore: number;       // 0 - 100 score of Grey Market Premium momentum
        demandIndex: number;    // Overall subscription heat (0 - 100)
        sizeFactor: number;     // Scaling penalty/boost based on issue size in Cr
    };
    risk_level: "LOW" | "MODERATE" | "HIGH" | "VERY_HIGH";
    key_drivers: string[];
}

/**
 * IPO listing-gain heuristic. Deterministic and transparent: grey-market premium,
 * subscription demand and issue size. (An earlier version blended an untrained
 * perceptron, which produced random output; it was removed.)
 */

export const predictIPOGains = (ipo: IPOData): IPOPredictionResult => {
    // If listed, return historical static listing state
    if (ipo.status === 'listed') {
        const actualGain = ipo.listing_price_est && ipo.issue_price
            ? Number((((ipo.listing_price_est - ipo.issue_price) / ipo.issue_price) * 100).toFixed(2))
            : 0;

        return {
            gain_percent: actualGain,
            sentiment: 'STABLE',
            confidence: 95,
            est_listing_price: ipo.listing_price_est || ipo.issue_price,
            model_version: "v5-listed-verified",
            breakdown: {
                qibScore: 90,
                gmpScore: 85,
                demandIndex: 88,
                sizeFactor: 1.0
            },
            risk_level: "LOW",
            key_drivers: ["Primary market listing finalized", "Exchange trading active"]
        };
    }

    const hasSubscription = Boolean(ipo.subscription && ipo.subscription.total > 0);
    const issuePrice = ipo.issue_price || 500;
    const gmpVal = ipo.gmp || 0;
    const gmpRatio = gmpVal / issuePrice; // e.g. 120 / 450 = 0.266

    // Sub-scores
    let qibScore = 50;
    const gmpScore = Math.min(Math.max(gmpRatio * 200, 0), 100);
    let demandIndex = 40;
    let sizeFactor = 1.0;
    const drivers: string[] = [];

    if (ipo.issue_size_cr) {
        if (ipo.issue_size_cr > 10000) {
            sizeFactor = 0.85; // Mega issue absorptive pressure
            drivers.push(`Large issue size (₹${ipo.issue_size_cr} Cr) requires sustained institutional inflow`);
        } else if (ipo.issue_size_cr < 500) {
            sizeFactor = 1.15; // Tight float velocity boost
            drivers.push(`Low public float (₹${ipo.issue_size_cr} Cr) accelerates listing momentum`);
        }
    }

    let finalGain = 0;
    let confidence = 50;
    let sentiment: IPOPredictionResult["sentiment"] = 'NEUTRAL';

    if (hasSubscription) {
        const { qib, nii, retail, total } = ipo.subscription!;

        // Feature Normalization for Neural Net
        const nQib = Math.min(Math.log10(qib + 1) / 2.5, 1);
        const nNii = Math.min(Math.log10(nii + 1) / 2.5, 1);
        const nRet = Math.min(Math.log10(retail + 1) / 2.0, 1);
        const nGmp = Math.min(gmpRatio, 1);
        const nSize = Math.min((ipo.issue_size_cr || 1000) / 15000, 1);

        qibScore = Math.min(Math.round(nQib * 100), 100);
        demandIndex = Math.min(Math.round((total / 50) * 100), 100);

        if (qib > 50) drivers.push(`Extremely high QIB institutional subscription (${qib.toFixed(1)}x)`);
        else if (qib > 10) drivers.push(`Strong institutional backing (${qib.toFixed(1)}x QIB)`);
        else if (qib < 1) drivers.push(`Cautious institutional participation (${qib.toFixed(1)}x QIB)`);

        if (gmpVal > 0) drivers.push(`Grey Market Premium actively trading at +₹${gmpVal} (${(gmpRatio * 100).toFixed(1)}%)`);

        // Demand model: institutional and retail heat on a log scale, plus the GMP signal.
        const demandGain = (nQib * 0.5 + nNii * 0.2 + nRet * 0.3) * 60 + nGmp * 40 - nSize * 5;

        // Weighted blend: 50% GMP direct + 35% demand model + 15% subscription heuristic
        const gmpHeuristic = (gmpRatio * 100);
        const subHeuristic = Math.min(total * 1.8, 70);

        finalGain = ((gmpHeuristic * 0.50) + (demandGain * 0.35) + (subHeuristic * 0.15)) * sizeFactor;
        confidence = Math.min(72 + (total > 10 ? 18 : total * 1.5) + (gmpVal > 0 ? 8 : 0), 98);
    } else {
        // Upcoming / Awaiting Subscription Data
        if (gmpVal > 0) {
            finalGain = (gmpRatio * 100) * sizeFactor;
            confidence = 68;
            drivers.push(`Grey Market Premium indicating +₹${gmpVal} (${(gmpRatio * 100).toFixed(1)}%) early yield`);
        } else {
            // Hot brand names check
            const prominentCompanies = ['swiggy', 'ntpc', 'waaree', 'hyundai', 'bajaj', 'nsdl', 'hexaware', 'zepto'];
            const isProminent = prominentCompanies.some(name => ipo.company_name.toLowerCase().includes(name));

            if (isProminent) {
                finalGain = 18.5;
                confidence = 52;
                drivers.push("High-profile market leader filing — robust retail interest expected");
            } else if (ipo.status === 'upcoming') {
                finalGain = 0;
                confidence = 25;
                drivers.push("Awaiting official bidding subscription data & Grey Market price discovery");
                sentiment = 'AWAITING_DATA';
            } else {
                finalGain = 0;
                confidence = 35;
                drivers.push("Subscription window closed — awaiting exchange allotment tally");
            }
        }
    }

    // Determine Final Sentiment & Risk Mapping
    if (sentiment !== 'AWAITING_DATA') {
        if (finalGain > 35) sentiment = 'BULLISH_AGGRESSIVE';
        else if (finalGain > 12) sentiment = 'BULLISH';
        else if (finalGain < -5) sentiment = 'BEARISH';
        else sentiment = 'NEUTRAL';
    }

    let risk_level: IPOPredictionResult["risk_level"] = "MODERATE";
    if (ipo.is_sme) {
        risk_level = finalGain > 30 ? "HIGH" : "VERY_HIGH";
        drivers.push("SME Segment offering: subject to higher liquidity variance & 1000-share lot minimums");
    } else if (finalGain > 50) {
        risk_level = "MODERATE";
    } else if (finalGain < 0) {
        risk_level = "HIGH";
    } else {
        risk_level = "LOW";
    }

    const estListingPrice = Number((issuePrice * (1 + Math.max(finalGain, -50) / 100)).toFixed(2));

    return {
        gain_percent: Number(finalGain.toFixed(2)),
        sentiment,
        confidence: Math.round(confidence),
        est_listing_price: estListingPrice,
        model_version: hasSubscription ? "v6-demand-gmp-heuristic" : (sentiment === 'AWAITING_DATA' ? "v6-data-pending" : "v6-gmp-heuristic"),
        breakdown: {
            qibScore,
            gmpScore: Math.round(gmpScore),
            demandIndex,
            sizeFactor: Number(sizeFactor.toFixed(2))
        },
        risk_level,
        key_drivers: drivers
    };
};
