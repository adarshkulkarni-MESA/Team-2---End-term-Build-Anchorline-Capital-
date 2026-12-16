/** Central, typed access to environment configuration. Never log values. */
const PAPER_URL = "https://paper-api.alpaca.markets";

function opt(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : undefined;
}

export const env = {
  get databaseUrl() { return opt("DATABASE_URL"); },
  get sessionSecret() { return opt("SESSION_SECRET"); },
  get cronSecret() { return opt("CRON_SECRET"); },
  get karthikPass() { return opt("KARTHIK_PASSCODE"); },
  get anandPass() { return opt("ANAND_PASSCODE"); },
  get familySalt() { return opt("FAMILY_PASSCODE_SALT") ?? opt("SESSION_SECRET"); },
  get alpacaKey() { return opt("ALPACA_KEY_ID"); },
  get alpacaSecret() { return opt("ALPACA_SECRET_KEY"); },
  get alpacaBase() { return (opt("ALPACA_BASE_URL") ?? PAPER_URL).replace(/\/+$/, ""); },
  get alpacaData() { return (opt("ALPACA_DATA_URL") ?? "https://data.alpaca.markets").replace(/\/+$/, ""); },
  get anthropicKey() { return opt("ANTHROPIC_API_KEY"); },
  get analystModel() { return opt("ANALYST_MODEL") ?? "claude-haiku-5-5"; },
  get emailModel() { return opt("EMAIL_MODEL") ?? "claude-sonnet-5-5"; },
  get llmBudgetUsd() { return Number(opt("DAILY_LLM_BUDGET_USD") ?? "5"); },
  get mailUser() { return opt("MAIL_USER"); },
  get mailPass() { return opt("MAIL_APP_PASSWORD")?.replace(/\s+/g, ""); },
  get smtpHost() { return opt("SMTP_HOST") ?? "smtp.gmail.com"; },
  get imapHost() { return opt("IMAP_HOST") ?? "imap.gmail.com"; },
  get reportTo() { return opt("REPORT_TO") ?? "squad_1@pg27.mesaschool.co"; },
  get authorizedSender() { return (opt("AUTHORIZED_SENDER") ?? "squad_1@pg27.mesaschool.co").toLowerCase(); },
  get secUserAgent() { return opt("SEC_USER_AGENT") ?? "AnchorlinePilot/1.0 (paper-trading research; set SEC_USER_AGENT)"; },
  get appUrl() { return opt("APP_URL") ?? (opt("VERCEL_PROJECT_PRODUCTION_URL") ? `https://${opt("VERCEL_PROJECT_PRODUCTION_URL")}` : "http://localhost:3000"); },
  get strictEmailAuth() { return (opt("EMAIL_AUTH_STRICT") ?? "true") !== "false"; },
  llmPrice() {
    // USD per million tokens. Configurable; the dashboard labels spend as "estimated".
    return {
      in: Number(opt("LLM_PRICE_IN_PER_MTOK") ?? "1"),
      out: Number(opt("LLM_PRICE_OUT_PER_MTOK") ?? "5"),
    };
  },
};

export const PAPER_BASE_URL = PAPER_URL;

/** Hard safety rail: this build may only ever talk to the Alpaca PAPER endpoint. */
export function assertPaperOnly(): void {
  // Local development may point at the offline mock broker on loopback; never in production.
  const localMock = process.env.NODE_ENV !== "production" && /^http:\/\/127\.0\.0\.1:\d+$/.test(env.alpacaBase);
  if (env.alpacaBase !== PAPER_URL && !localMock) {
    throw new Error(`REFUSED: ALPACA_BASE_URL must be exactly ${PAPER_URL}. Live trading is never allowed in this build.`);
  }
}

export function integrationFlags() {
  return {
    database: !!env.databaseUrl,
    alpaca: !!(env.alpacaKey && env.alpacaSecret),
    llm: !!env.anthropicKey,
    mail: !!(env.mailUser && env.mailPass),
  };
}
