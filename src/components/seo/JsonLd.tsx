export default function JsonLd() {
    const jsonLd = {
        "@context": "https://schema.org",
        "@type": "SoftwareApplication",
        name: "ShursunT",
        applicationCategory: "FinanceApplication",
        operatingSystem: "Web",
        offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
        description:
            "Market analysis terminal for NSE stocks, crypto, IPOs and mutual funds: live prices, candlestick charts, model-driven signals and AI research. Analysis only — no trading.",
    };
    return (
        <script
            id="shursunt-json-ld"
            type="application/ld+json"
            // Static, trusted JSON built above.
            dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
    );
}
