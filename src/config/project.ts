export interface LaunchpadProjectPreferences {
  readonly name: string;
  readonly preferredOwnerFeePercent: number;
  readonly chainId: 91342;
  readonly chainName: string;
  readonly sdkVersion: '0.4.4';
  readonly docsUrl: string;
  readonly faucetUrl: string;
}

export const PROJECT_PREFERENCES: LaunchpadProjectPreferences = {
  name: 'GIWAFUN',
  preferredOwnerFeePercent: 1.5,
  chainId: 91342,
  chainName: 'GIWA Sepolia',
  sdkVersion: '0.4.4',
  docsUrl: 'https://docs.ammora.org/#launchpad-builder',
  faucetUrl: 'https://faucet.giwa.io',
};
