import {writeFile} from 'node:fs/promises';
import {cpus} from 'node:os';
import puppeteer from 'puppeteer-core';

export async function launchBrowser(
  width = 1280,
  height = 800,
  protocolTimeout = 420000
) {
  const browser = await puppeteer.launch({
    ...(process.env.CHROME_PATH
      ? {executablePath: process.env.CHROME_PATH}
      : {channel: 'chrome'}),
    headless: true,
    protocolTimeout,
    defaultViewport: {width, height, deviceScaleFactor: 1}
  });
  // Chrome helper processes can inherit the log pipes and keep Node alive
  // for minutes after the browser itself has exited on macOS.
  const child = browser.process();
  child?.once('exit', () => {
    child.stdout?.destroy();
    child.stderr?.destroy();
  });
  return browser;
}

export async function environment(browser) {
  return {
    started: new Date().toISOString(),
    browser: await browser.version(),
    node: process.version,
    platform: process.platform + '-' + process.arch,
    cpu: cpus()[0].model
  };
}

// Alternate A/B. With three builds, six rounds cover all permutations.
export function sampleOrder(names, rounds) {
  return Array.from({length: rounds}, (_, i) => {
    const offset = names.length === 3 ? i % 3 : 0;
    const order = names.slice(offset).concat(names.slice(0, offset));
    return i % 2 ? order.reverse() : order;
  });
}

function percentile(samples, fraction) {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.ceil(fraction * sorted.length) - 1];
}

export function summarize(samples) {
  const result = {};
  for (const name of Object.keys(samples[0])) {
    const all = samples.flatMap(sample => sample[name]);
    if (!all.length || !all.every(Number.isFinite)) {
      throw new Error('Invalid samples for ' + name);
    }
    if (Array.isArray(samples[0][name])) {
      result[name + 'P95'] = percentile(all, 0.95);
    }
    result[name] = percentile(all, 0.5);
  }
  return result;
}

export async function save(report, out) {
  if (!out) return;
  const rounded = (_, value) =>
    typeof value === 'number' ? +value.toFixed(3) : value;
  await writeFile(out, JSON.stringify(report, rounded, 2) + '\n');
}
