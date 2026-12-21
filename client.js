window.__ModuleLoader__.load({
  id: '@local/session-price',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const DEFAULT_RATE = { usdRub: 83.2114 * 1.03, source: 'fallback', fetchedAt: 0 }
    // The Session panel requires a non-empty label and renders a header for
    // every section. Hide this section's header so the card is just the price;
    // the zero-width label above keeps the section itself registered. Keep the
    // rest of the panel intact and remove only the parts marked for this build:
    // the Environment section, the dsh-context section heading, its usage
    // percentage, its Delta/Timeline button, and its subagent footer count.
    const PANEL_CSS = [
      '[data-session-panel-section="session-price"] > :first-child { display: none !important; }',
      '[data-session-panel-section="session-price"] { margin-top: 0 !important; padding-top: 0 !important; border-top: 0 !important; }',
      '[data-session-panel-section="environment"] { display: none !important; }',
      '[data-session-panel-section="dsh-context"] > :first-child { display: none !important; }',
      '[data-session-panel-section="dsh-context"] .lc-psec-pct { display: none !important; }',
      '[data-session-panel-section="dsh-context"] .lc-psec-steps { display: none !important; }',
      '[data-session-panel-section="dsh-context"] .lc-psec-foot-body > .lc-psec-unit:last-child { display: none !important; }',
      '[data-session-panel-section="dsh-context"] .lc-psec-foot-body > .lc-psec-unit:nth-last-child(2) > .lc-psec-sep { display: none !important; }',
    ].join(' ')

    const dictionaries = {
      ru: {
        numberLocale: 'ru-RU',
        unavailable: 'Нет цены',
        tooltipSaved: 'Экономия на кэше: {amount}',
        tooltipNoCache: 'Без кэша: {amount}',
        tooltipPeak: 'Пик: {peak} · вне пика: {off}',
        tooltipRate: 'Курс ЦБ +3%: {rate} ₽/$',
        tooltipFallbackRate: 'Курс не обновлён, используется запасной',
        tooltipUnpriced: 'Без цены: {calls}',
        tooltipLoading: 'Загрузка оценки…',
        monthTooltip: 'Оценка расходов за календарный месяц по всем сеансам',
        monthLoading: '…',
        monthUnavailable: '—',
      },
      en: {
        numberLocale: 'en-US',
        unavailable: 'No price',
        tooltipSaved: 'Saved by cache: {amount}',
        tooltipNoCache: 'Without cache: {amount}',
        tooltipPeak: 'Peak: {peak} · off-peak: {off}',
        tooltipRate: 'CBR rate +3%: {rate} ₽/$',
        tooltipFallbackRate: 'Rate not refreshed; using fallback',
        tooltipUnpriced: 'Unpriced calls: {calls}',
        tooltipLoading: 'Loading estimate…',
        monthTooltip: 'Estimated spend for the calendar month across all sessions',
        monthLoading: '…',
        monthUnavailable: '—',
      },
      zh: {
        numberLocale: 'zh-CN',
        unavailable: '暂无价格',
        tooltipSaved: '缓存节省：{amount}',
        tooltipNoCache: '无缓存：{amount}',
        tooltipPeak: '高峰：{peak} · 低谷：{off}',
        tooltipRate: '央行汇率 +3%：{rate} ₽/$',
        tooltipFallbackRate: '汇率未更新，使用备用值',
        tooltipUnpriced: '未计价调用：{calls}',
        tooltipLoading: '正在加载费用…',
        monthTooltip: '所有会话按自然月估算的支出',
        monthLoading: '…',
        monthUnavailable: '—',
      },
    }

    function formatUsd(value, locale) {
      const digits = value > 0 && value < 0.0001 ? 6 : 4
      return `${new Intl.NumberFormat(locale, {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      }).format(value)} $`
    }

    function formatUsdFixed(value, locale, digits) {
      return `${new Intl.NumberFormat(locale, {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      }).format(value)} $`
    }

    function formatRub(value, locale) {
      return `${new Intl.NumberFormat(locale, {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
      }).format(value)} ₽`
    }

    function formatRate(value, locale) {
      return new Intl.NumberFormat(locale, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(value)
    }

    function useRubRate() {
      const [rate, setRate] = React.useState(DEFAULT_RATE)
      React.useEffect(() => {
        const controller = new AbortController()
        let live = true
        const load = () => {
          fetch('/api/session-price/rate', {
            headers: { accept: 'application/json' },
            signal: controller.signal,
          })
            .then(response => response.ok ? response.json() : null)
            .then((data) => {
              if (!live || data === null || typeof data !== 'object') return
              if (Number.isFinite(data.usdRub) && data.usdRub > 0) {
                setRate({
                  usdRub: data.usdRub,
                  source: typeof data.source === 'string' ? data.source : 'cbr',
                  fetchedAt: Number.isFinite(data.fetchedAt) ? data.fetchedAt : 0,
                })
              }
            })
            .catch(() => {})
        }
        load()
        const timer = setInterval(load, 6 * 60 * 60 * 1000)
        return () => {
          live = false
          clearInterval(timer)
          controller.abort()
        }
      }, [])
      return rate
    }

    function currentMonthRange() {
      const now = new Date()
      const start = new Date(now.getFullYear(), now.getMonth(), 1)
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 1)
      return { from: start.getTime(), to: end.getTime(), monthDate: start }
    }

    function MonthPrice(props) {
      const t = props.t
      const locale = t('numberLocale')
      const rate = useRubRate()
      const [state, setState] = React.useState({ loading: true, costUsd: null, monthDate: new Date() })
      React.useEffect(() => {
        const controller = new AbortController()
        let live = true
        const load = () => {
          const { from, to, monthDate } = currentMonthRange()
          fetch(`/api/session-price/month?from=${from}&to=${to}`, {
            headers: { accept: 'application/json' },
            signal: controller.signal,
          })
            .then(response => response.ok ? response.json() : null)
            .then((data) => {
              if (!live) return
              if (data === null || typeof data !== 'object' || !Number.isFinite(data.costUsd)) {
                setState(current => current.loading
                  ? { loading: false, costUsd: null, monthDate }
                  : current)
                return
              }
              setState({ loading: false, costUsd: data.costUsd, monthDate })
            })
            .catch(() => {
              if (live) {
                setState(current => current.loading
                  ? { loading: false, costUsd: null, monthDate: current.monthDate }
                  : current)
              }
            })
        }
        load()
        const timer = setInterval(load, 5 * 60 * 1000)
        return () => {
          live = false
          clearInterval(timer)
          controller.abort()
        }
      }, [])
      const monthLabel = `${new Intl.DateTimeFormat('en-US', { month: 'short' }).format(state.monthDate).toLowerCase()}:`
      const usdText = state.costUsd === null ? null : formatUsdFixed(state.costUsd, locale, 1)
      const rubText = state.costUsd === null ? null : formatRub(state.costUsd * rate.usdRub, locale)
      return h('span', {
        'data-session-price-month': '',
        title: t('monthTooltip'),
        style: {
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          marginLeft: 'auto',
          marginTop: '4px',
          color: 'var(--dsw-alias-label-secondary)',
          whiteSpace: 'nowrap',
          fontVariantNumeric: 'tabular-nums',
        },
      },
      h('span', {
        style: {
          fontSize: '10px',
          lineHeight: '1',
          opacity: 0.8,
        },
      }, monthLabel),
      h('span', {
        style: {
          display: 'inline-flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: '0',
          padding: '0',
          border: '0',
          fontSize: '10px',
          lineHeight: '1',
        },
      },
      h('span', null, usdText === null
        ? state.loading ? t('monthLoading') : t('monthUnavailable')
        : usdText),
      usdText === null ? null : h('span', null, rubText)))
    }

    function SessionPrice(props) {
      const t = props.t
      const price = props.useProjection('sessionPrice')
      const rate = useRubRate()
      const locale = t('numberLocale')
      const pricedCalls = price?.pricedCalls ?? 0
      const unpricedCalls = price?.unpricedCalls ?? 0
      const loading = price === undefined
      const unusable = pricedCalls === 0 && unpricedCalls > 0
      const usd = price?.costUsd ?? 0
      const usdText = loading
        ? '…'
        : unusable
          ? t('unavailable')
          : `${formatUsdFixed(usd, locale, 2)}${unpricedCalls > 0 ? '*' : ''}`
      const rubText = loading || unusable ? '' : `≈ ${formatRub(usd * rate.usdRub, locale)}`
      const savedText = formatUsd(price?.cacheSavingsUsd ?? 0, locale)
      const tooltip = loading
        ? t('tooltipLoading')
        : [
          t('tooltipNoCache', { amount: formatUsd(price?.costNoCacheUsd ?? 0, locale) }),
          t('tooltipSaved', { amount: formatUsd(price?.cacheSavingsUsd ?? 0, locale) }),
          t('tooltipPeak', { peak: price?.peakCalls ?? 0, off: price?.offPeakCalls ?? 0 }),
          t('tooltipRate', { rate: formatRate(rate.usdRub, locale) }),
          ...rate.source === 'cbr' ? [] : [t('tooltipFallbackRate')],
          ...unpricedCalls > 0 ? [t('tooltipUnpriced', { calls: unpricedCalls })] : [],
        ].join('\n')
      const detailsId = React.useId()

      return h('div', {
        'data-session-price': '',
        role: 'group',
        tabIndex: 0,
        title: tooltip,
        'aria-describedby': detailsId,
        style: {
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          gap: '5px',
          minWidth: 0,
          padding: '1px 0 2px',
        },
      },
      h('style', { key: 'hide-section-header' }, PANEL_CSS),
      h('div', {
        style: {
          display: 'flex',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '6px',
          minWidth: 0,
        },
      },
      h('div', {
        style: {
          display: 'flex',
          alignItems: 'baseline',
          flexWrap: 'wrap',
          gap: '7px',
          minWidth: 0,
          flex: '1 1 auto',
        },
      },
      h('span', {
        style: {
          color: 'var(--dsw-alias-label-primary)',
          fontSize: unusable ? '14px' : '22px',
          fontWeight: 600,
          lineHeight: 1.1,
          letterSpacing: '-0.01em',
          fontVariantNumeric: 'tabular-nums',
          whiteSpace: 'nowrap',
        },
      }, usdText),
      rubText === '' ? null : h('span', {
        style: {
          color: 'var(--dsw-alias-label-secondary)',
          fontSize: '13px',
          fontWeight: 400,
          lineHeight: 1.2,
          fontVariantNumeric: 'tabular-nums',
          whiteSpace: 'nowrap',
        },
      }, rubText)),
      h(MonthPrice, { t })),
      h('span', {
        id: detailsId,
        style: {
          position: 'absolute',
          width: '1px',
          height: '1px',
          padding: 0,
          margin: '-1px',
          overflow: 'hidden',
          clip: 'rect(0, 0, 0, 0)',
          whiteSpace: 'nowrap',
          border: 0,
        },
      }, tooltip))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register('sessionPrice', dictionaries), 'session-price: dictionaries')
        ctx.slots.inject('conversation.session.panel.section', () => ctx.slots.register({
          name: 'conversation.session.panel.section',
          id: 'session-price',
          order: 5,
          locale: 'sessionPrice',
          // The panel requires a non-empty label to show the section; a zero-width
          // space keeps the price visible without printing a heading.
          label: () => '\u200b',
        }, SessionPrice))
      },
    }
  },
})
