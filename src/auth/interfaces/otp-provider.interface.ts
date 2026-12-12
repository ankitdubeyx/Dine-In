/**
 * Extension point for optional Staff OTP login in future releases.
 * Not wired to an active endpoint yet per specification.
 */
export interface OtpChallengeResult {
  challengeId: string;
  expiresAt: Date;
}

export interface OtpProvider {
  sendOtp(phoneE164: string): Promise<OtpChallengeResult>;
  verifyOtp(challengeId: string, code: string): Promise<boolean>;
}
