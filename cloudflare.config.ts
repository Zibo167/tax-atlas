export default {
  worker: {
    name: 'tax-atlas',
    compatibilityDate: '2026-12-29',
    assets: {
      notFoundHandling: 'single-page-application',
    },
    domains: ['tax.zibo-zhou.top'],
    observability: {
      enabled: true,
      traces: {
        enabled: true,
        headSamplingRate: 0.1,
      },
    },
  },
}
