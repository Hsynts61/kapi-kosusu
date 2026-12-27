/**
 * Ethical, optional Rewarded Ad provider abstraction.
 * When no ad network SDK is attached, isAvailable() returns false so zero ad UI is rendered.
 */

export type RewardedPlacement = "double_coins" | "revive_once";

export interface AdProvider {
  isAvailable(): boolean;
  showRewarded(placement: RewardedPlacement): Promise<boolean>;
}

class NullAdProvider implements AdProvider {
  public isAvailable(): boolean {
    return false;
  }

  public async showRewarded(): Promise<boolean> {
    return false;
  }
}

export const adProvider: AdProvider = new NullAdProvider();
