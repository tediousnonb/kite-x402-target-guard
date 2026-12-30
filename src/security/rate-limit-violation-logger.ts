export interface SecurityViolationLog {
  clientIp: string;
  endpoint: string;
  violationCount: number;
  quarantinedUntil: number;
}

const DEFAULT_QUARANTINE_SECONDS = 300;

export class RateLimitViolationLogger {
  private violations = new Map<string, SecurityViolationLog>();

  public logBreach(clientIp: string, endpoint: string, quarantineDurationSeconds = DEFAULT_QUARANTINE_SECONDS): SecurityViolationLog {
    assertNonEmptyString(clientIp, 'clientIp');
    assertNonEmptyString(endpoint, 'endpoint');

    const safeBaseSeconds = normalizeQuarantineSeconds(quarantineDurationSeconds);
    const existing = this.violations.get(clientIp);
    const count = (existing?.violationCount || 0) + 1;
    const quarantinedUntil = Date.now() + quarantineDurationDuration(count, safeBaseSeconds) * 1000;

    const record: SecurityViolationLog = {
      clientIp,
      endpoint,
      violationCount: count,
      quarantinedUntil,
    };
    this.violations.set(clientIp, record);
    return record;
  }
}

function assertNonEmptyString(value: unknown, fieldName: string): void {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty string`);
  }
}

function normalizeQuarantineSeconds(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return DEFAULT_QUARANTINE_SECONDS;
  }
  return value;
}

function quarantineDurationDuration(count: number, baseSec: number): number {
  return baseSec * Math.min(count, 5);
}
