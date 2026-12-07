// Analytics is DISABLED in noir.
//
// This module previously initialised PostHog and transmitted usage events to
// us.i.posthog.com. All external transmission has been removed. The public API
// below is preserved as a local no-op so existing call sites keep compiling and
// nothing ever leaves this machine.

import type {
  EventName,
  AnalyticsSettings,
} from './types';

export * from './types';
export * from './events';
export { ConsentManager } from './consent';
export { ResourceMonitor, resourceMonitor } from './resourceMonitor';

class AnalyticsService {
  private static instance: AnalyticsService;
  private currentScreen: string = 'app_start';

  private constructor() {}

  static getInstance(): AnalyticsService {
    if (!AnalyticsService.instance) {
      AnalyticsService.instance = new AnalyticsService();
    }
    return AnalyticsService.instance;
  }

  async initialize(): Promise<void> {
    // No-op: analytics disabled, no external transmission.
  }

  async enable(): Promise<void> {
    // No-op: analytics disabled.
  }

  async disable(): Promise<void> {
    // No-op: analytics disabled.
  }

  async deleteAllData(): Promise<void> {
    // No-op: no analytics data is ever collected.
  }

  setScreen(screenName: string): void {
    this.currentScreen = screenName;
  }

  track(_eventName: EventName | string, _properties?: Record<string, any>): void {
    // No-op: analytics disabled.
  }

  identify(_traits?: Record<string, any>): void {
    // No-op: analytics disabled.
  }

  shutdown(): void {
    // No-op.
  }

  isEnabled(): boolean {
    return false;
  }

  hasConsented(): boolean {
    return false;
  }

  getSettings(): AnalyticsSettings | null {
    return null;
  }
}

// Export singleton instance
export const analytics = AnalyticsService.getInstance();

// Export for direct usage
export default analytics;

/**
 * Performance tracking utility. Metrics are kept in-memory only and are never
 * transmitted anywhere.
 */
export class PerformanceTracker {
  private static performanceData: Map<string, number[]> = new Map();

  static recordMetric(operation: string, duration: number): void {
    if (!this.performanceData.has(operation)) {
      this.performanceData.set(operation, []);
    }

    const data = this.performanceData.get(operation)!;
    data.push(duration);

    // Keep last 100 measurements for memory efficiency
    if (data.length > 100) {
      data.shift();
    }
  }

  static getStats(operation: string): { p50: number; p95: number; p99: number; count: number } | null {
    const data = this.performanceData.get(operation);
    if (!data || data.length === 0) return null;

    const sorted = [...data].sort((a, b) => a - b);
    return {
      p50: sorted[Math.floor(sorted.length * 0.5)],
      p95: sorted[Math.floor(sorted.length * 0.95)],
      p99: sorted[Math.floor(sorted.length * 0.99)],
      count: data.length,
    };
  }

  static clear(operation?: string): void {
    if (operation) {
      this.performanceData.delete(operation);
    } else {
      this.performanceData.clear();
    }
  }
}
