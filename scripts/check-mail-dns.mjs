#!/usr/bin/env node
// Read-only check of the mail DNS posture (SPF, DMARC, MX) for the sending domain and for the public domain.
// Usage: node scripts/check-mail-dns.mjs [domain ...]      (default: roundmates.net)
// Exit code 1 when a domain has a weak or missing record. It never writes anything.
import { promises as dns } from 'node:dns';

const domains = process.argv.slice(2).length ? process.argv.slice(2) : ['roundmates.net'];
let failed = false;

async function txt(name) {
  try {
    return (await dns.resolveTxt(name)).map((parts) => parts.join(''));
  } catch (error) {
    if (['ENODATA', 'ENOTFOUND'].includes(error.code)) return [];
    throw error;
  }
}

function report(ok, label, detail) {
  if (!ok) failed = true;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}: ${detail}`);
}

for (const domain of domains) {
  console.log(`\n== ${domain}`);
  const spf = (await txt(domain)).filter((r) => r.toLowerCase().startsWith('v=spf1'));
  report(spf.length === 1, 'SPF', spf.length === 1 ? spf[0] : `${spf.length} records (exactly one is required)`);
  if (spf.length === 1) {
    const all = /\s([-~?+]?)all\s*$/.exec(spf[0]);
    report(!!all && all[1] === '-', 'SPF policy', all ? `"${all[1]}all"` : 'no "all" mechanism at the end');
  }

  const dmarc = (await txt(`_dmarc.${domain}`)).filter((r) => r.toLowerCase().startsWith('v=dmarc1'));
  report(dmarc.length === 1, 'DMARC', dmarc.length === 1 ? dmarc[0] : `${dmarc.length} records (exactly one is required)`);
  if (dmarc.length === 1) {
    const policy = /(?:^|;)\s*p=(\w+)/i.exec(dmarc[0])?.[1]?.toLowerCase();
    report(policy === 'reject' || policy === 'quarantine', 'DMARC policy', `p=${policy ?? 'missing'}`);
  }

  try {
    const mx = await dns.resolveMx(domain);
    console.log(`INFO MX: ${mx.length ? mx.map((m) => `${m.priority} ${m.exchange}`).join(', ') : 'none'}`);
  } catch (error) {
    console.log(`INFO MX: none (${error.code})`);
  }
}

process.exit(failed ? 1 : 0);
