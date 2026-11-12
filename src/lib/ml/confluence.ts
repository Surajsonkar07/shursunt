/**
 * Confluence = how many models genuinely agree with the direction of the final signal.
 *
 * A model only gets a vote when its lean is meaningful (|direction| ≥ VOTE_DEADBAND); a model that is
 * effectively neutral is counted as neutral, not as a supporter. Each model is counted once.
 */

export const VOTE_DEADBAND = 0.1;

export type Lean = -1 | 0 | 1;
export type VoteSide = "BUY" | "SELL" | "HOLD";

export function lean(direction: number | null | undefined, deadband = VOTE_DEADBAND): Lean {
    if (typeof direction !== "number" || !Number.isFinite(direction) || Math.abs(direction) < deadband) return 0;
    return direction > 0 ? 1 : -1;
}

export interface ModelVote {
    id: string;
    label: string;
    /** raw direction in −1…+1 as produced by the model */
    direction: number;
    side: VoteSide;
    /** the model's own confidence, 0–100, when it reports one */
    confidence: number | null;
    detail?: string;
}

export function makeVote(id: string, label: string, direction: number | null | undefined, confidence?: number | null, detail?: string): ModelVote {
    const l = lean(direction);
    return {
        id,
        label,
        direction: typeof direction === "number" && Number.isFinite(direction) ? direction : 0,
        side: l > 0 ? "BUY" : l < 0 ? "SELL" : "HOLD",
        confidence: typeof confidence === "number" && Number.isFinite(confidence) ? confidence : null,
        detail,
    };
}

export type ConfluenceLevel = "OCTET" | "SEXTET" | "QUINTUPLE" | "TRIPLE" | "PARTIAL" | "MIXED" | "NONE";

export interface Tally {
    /** votes on the side of the overall direction */
    agree: number;
    /** votes against it */
    oppose: number;
    neutral: number;
    total: number;
    level: ConfluenceLevel;
    /** confidence points added (or removed) for agreement */
    bonus: number;
    summary: string;
}

/**
 * @param overallDirection the weighted direction of the whole ensemble; its sign is the side being judged
 */
export function tallyVotes(votes: ModelVote[], overallDirection: number): Tally {
    const side = overallDirection > 0 ? "BUY" : overallDirection < 0 ? "SELL" : null;
    const agree = side ? votes.filter((v) => v.side === side).length : 0;
    const oppose = side ? votes.filter((v) => v.side !== "HOLD" && v.side !== side).length : votes.filter((v) => v.side !== "HOLD").length;
    const neutral = votes.length - agree - oppose;

    let level: ConfluenceLevel = "NONE";
    let bonus = 0;
    if (agree > oppose) {
        if (agree >= 7) [level, bonus] = ["OCTET", 30];
        else if (agree >= 5) [level, bonus] = ["SEXTET", 22];
        else if (agree >= 4) [level, bonus] = ["QUINTUPLE", 15];
        else if (agree >= 3) [level, bonus] = ["TRIPLE", 10];
        else if (agree >= 2) [level, bonus] = ["PARTIAL", 4];
    } else if (oppose > 0) {
        level = "MIXED";
    }
    // Every model that actively disagrees costs confidence.
    bonus -= oppose * 5;

    const word = side === "BUY" ? "buy" : side === "SELL" ? "sell" : "either side";
    const summary = `${agree} of ${votes.length} models lean ${word}, ${oppose} against, ${neutral} neutral`;
    return { agree, oppose, neutral, total: votes.length, level, bonus, summary };
}
