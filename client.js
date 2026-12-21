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

    // The current-session permission trigger is the "Full access" badge above
    // the composer. Remove that badge from the page; the permission can still
    // be changed with `/permission` or in General settings.
    const GLOBAL_CSS = [
      '[data-slot="conversation.input.permission"] { display: none !important; }',
    ].join('\n')

    const dictionaries = {
      ru: {
        headerOpenPanel: 'Открыть панель цены сеанса',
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
        headerOpenPanel: 'Open the session price panel',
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
        headerOpenPanel: '打开会话价格面板',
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

    function priceTexts(price, t, rate, locale) {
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
      return { usdText, rubText, tooltip, loading, unusable }
    }

    function SessionPrice(props) {
      const t = props.t
      const price = props.useProjection('sessionPrice')
      const rate = useRubRate()
      const locale = t('numberLocale')
      const { usdText, rubText, tooltip, unusable } = priceTexts(price, t, rate, locale)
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

    const MOBILE_HEADER_QUERY = '(max-width: 767px)'

    // On a phone the price block is the panel's entry: hide the stock list
    // toggle and put the block on the second header row (the View tabs row)
    // where the header has free space. HeaderPriceContent measures that row
    // at runtime, so it lands in the right place in the browser and in the
    // phone app's WebView, whose header geometry differs from the stock one.
    const HEADER_CSS = [
      '@media (max-width: 767px) {',
      '  [data-session-panel-toggle] { display: none !important; }',
      '}',
      // Keep a comfortable touch target around the compact text. The app's
      // phone layout may also enforce one with its own min-size rule.
      '@media (pointer: coarse) {',
      '  [data-session-price-header] {',
      '    min-width: 44px !important;',
      '    min-height: 44px !important;',
      '  }',
      '}',
      '[data-session-price-header]:active { opacity: 0.7; }',
      '[data-session-price-header]:focus-visible {',
      '  outline: 2px solid var(--dsw-alias-label-primary, currentColor);',
      '  outline-offset: 2px;',
      '  border-radius: 4px;',
      '}',
    ].join('\n')

    // A compact current-price block for the chat header on narrow screens.
    // Tapping it opens the Session panel, so the panel toggle button is not
    // needed on a phone. It is one block on one line: USD and RUB, no month.
    function HeaderPriceContent(props) {
      const t = props.t
      const price = props.useProjection('sessionPrice')
      const rate = useRubRate()
      const locale = t('numberLocale')
      const { usdText, rubText, tooltip, unusable } = priceTexts(price, t, rate, locale)
      const chipRef = React.useRef(null)
      const openPanel = () => {
        // The stock Session panel toggle owns the panel's visibility state.
        // Trigger its click; the button is hidden on mobile but stays mounted.
        const button = document.getElementById(`dsh-session-panel-toggle-${props.sessionId}`)
          ?? document.querySelector('[data-session-panel-toggle]')
        if (button !== null) button.click()
      }
      const onKeyDown = (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        openPanel()
      }

      // Measure the View tabs row instead of relying on its pixel position.
      // The stock header and the app's WebView wrapper do not have identical
      // heights, so a top/right offset breaks in one of them. An absolute
      // block centered on the first tab label is independent of both layouts.
      // Its containing block is the title row: that row is a container-type
      // (layout containment) and is made position: relative here, so the
      // coordinates below stay stable instead of depending on the WebView.
      // Raising the title row above the tabs also raises the block.
      React.useLayoutEffect(() => {
        const chip = chipRef.current
        if (chip === null) return
        const header = chip.closest('header')
        if (header === null) return
        if (typeof window === 'undefined' || typeof document === 'undefined') return

        let frame = 0
        let raisedTitleRow = null
        let previousTitleRowPosition = ''
        let previousTitleRowZIndex = ''
        const hiddenToggles = new Map()

        const restoreTitleRow = () => {
          if (raisedTitleRow === null) return
          raisedTitleRow.style.position = previousTitleRowPosition
          raisedTitleRow.style.zIndex = previousTitleRowZIndex
          raisedTitleRow = null
        }

        const hideToggles = () => {
          for (const toggle of header.querySelectorAll('[data-session-panel-toggle]')) {
            if (hiddenToggles.has(toggle)) continue
            hiddenToggles.set(toggle, {
              value: toggle.style.getPropertyValue('display'),
              priority: toggle.style.getPropertyPriority('display'),
            })
            toggle.style.setProperty('display', 'none', 'important')
          }
        }

        const clearChipPosition = () => {
          for (const property of ['position', 'top', 'right', 'left', 'bottom', 'zIndex', 'transform']) {
            chip.style.removeProperty(property)
          }
        }

        const place = () => {
          frame = 0
          hideToggles()
          const tabs = header.querySelector('[data-conversation-tabs]')
          const tabsRow = tabs === null ? null : tabs.parentElement
          if (tabs === null || tabsRow === null) {
            clearChipPosition()
            restoreTitleRow()
            return
          }
          const tab = tabs.querySelector('[role="tab"]')
          if (tab === null) {
            clearChipPosition()
            restoreTitleRow()
            return
          }
          const titleRow = tabsRow.previousElementSibling
          if (titleRow !== raisedTitleRow) {
            restoreTitleRow()
            raisedTitleRow = titleRow
            if (raisedTitleRow !== null) {
              previousTitleRowPosition = raisedTitleRow.style.position
              previousTitleRowZIndex = raisedTitleRow.style.zIndex
              raisedTitleRow.style.position = 'relative'
              raisedTitleRow.style.zIndex = '2'
            }
          }
          if (raisedTitleRow === null) {
            clearChipPosition()
            return
          }
          // Center on the label's text line rather than on the padded button;
          // the tab extends 10px above and below its text as a hit target.
          const label = tab.querySelector('[class*="_tabLabel"]') ?? tab
          const labelRect = label.getBoundingClientRect()
          const line = labelRect.height > 0 ? labelRect : tab.getBoundingClientRect()
          if (line.height === 0) {
            clearChipPosition()
            restoreTitleRow()
            return
          }
          const centerY = line.top + line.height / 2
          const headerRect = header.getBoundingClientRect()
          const titleRect = raisedTitleRow.getBoundingClientRect()
          const headerStyle = window.getComputedStyle(header)
          const paddingRight = Number.parseFloat(headerStyle.paddingRight) || 0
          const right = Math.max(0, titleRect.right - (headerRect.right - paddingRight))
          const top = centerY - titleRect.top

          chip.style.position = 'absolute'
          chip.style.top = `${top}px`
          chip.style.right = `${right}px`
          chip.style.left = 'auto'
          chip.style.bottom = 'auto'
          chip.style.zIndex = '3'
          chip.style.transform = 'translateY(-50%)'
        }

        const schedule = () => {
          if (frame !== 0) return
          frame = window.requestAnimationFrame(place)
        }

        place()

        const resizeObserver = typeof ResizeObserver === 'undefined'
          ? null
          : new ResizeObserver(schedule)
        resizeObserver?.observe(header)
        const mutationObserver = typeof MutationObserver === 'undefined'
          ? null
          : new MutationObserver(schedule)
        mutationObserver?.observe(header, { childList: true, subtree: true, characterData: true })
        window.addEventListener('resize', schedule)
        window.addEventListener('orientationchange', schedule)
        window.visualViewport?.addEventListener('resize', schedule)
        return () => {
          if (frame !== 0) window.cancelAnimationFrame(frame)
          resizeObserver?.disconnect()
          mutationObserver?.disconnect()
          window.removeEventListener('resize', schedule)
          window.removeEventListener('orientationchange', schedule)
          window.visualViewport?.removeEventListener('resize', schedule)
          clearChipPosition()
          restoreTitleRow()
          for (const [toggle, previous] of hiddenToggles) {
            if (previous.value === '') toggle.style.removeProperty('display')
            else toggle.style.setProperty('display', previous.value, previous.priority)
          }
        }
      }, [])

      return h(React.Fragment, null,
        h('style', { key: 'header-price-style' }, HEADER_CSS),
        h('div', {
          'data-session-price-header': '',
          ref: chipRef,
          role: 'button',
          tabIndex: 0,
          title: tooltip,
          'aria-label': `${usdText}${rubText === '' ? '' : ` ${rubText}`}, ${t('headerOpenPanel')}`,
          // Keep the panel's outside-pointerdown dismissal from closing it
          // before the click below runs its toggle, so the block closes the
          // panel too instead of reopening it in the same tap.
          onPointerDown: (event) => {
            event.stopPropagation()
            event.nativeEvent.stopImmediatePropagation?.()
          },
          onClick: openPanel,
          onKeyDown,
          style: {
            display: 'inline-flex',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            flex: 'none',
            gap: '0',
            minWidth: 0,
            padding: '0 2px',
            lineHeight: 1,
            whiteSpace: 'nowrap',
            fontVariantNumeric: 'tabular-nums',
            cursor: 'pointer',
            userSelect: 'none',
            WebkitTapHighlightColor: 'transparent',
          },
        },
        h('span', {
          style: {
            display: 'inline-flex',
            alignItems: 'baseline',
            gap: '4px',
            minWidth: 0,
          },
        },
        h('span', {
          style: {
            color: 'var(--dsw-alias-label-primary)',
            fontSize: unusable ? '11px' : '13px',
            fontWeight: 600,
            lineHeight: 1,
          },
        }, usdText),
        rubText === '' ? null : h('span', {
          style: {
            color: 'var(--dsw-alias-label-secondary)',
            fontSize: '11px',
            fontWeight: 400,
            lineHeight: 1,
          },
        }, rubText))))
    }

    function HeaderPrice(props) {
      const narrow = props.useMediaQuery(MOBILE_HEADER_QUERY)
      if (!narrow) return null
      return h(HeaderPriceContent, {
        t: props.t,
        useProjection: props.useProjection,
        sessionId: props.sessionId,
      })
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register('sessionPrice', dictionaries), 'session-price: dictionaries')
        ctx.effect(() => {
          const style = document.createElement('style')
          style.setAttribute('data-session-price-style', '')
          style.textContent = GLOBAL_CSS
          document.head.appendChild(style)
          return () => { style.remove() }
        }, 'session-price: global styles')
        ctx.slots.inject('conversation.session.panel.section', () => ctx.slots.register({
          name: 'conversation.session.panel.section',
          id: 'session-price',
          order: 5,
          locale: 'sessionPrice',
          // The panel requires a non-empty label to show the section; a zero-width
          // space keeps the price visible without printing a heading.
          label: () => '\u200b',
        }, SessionPrice))
        ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
          name: 'conversation.session.header.utilities',
          id: 'session-price-header',
          order: 0,
          locale: 'sessionPrice',
        }, HeaderPrice))
      },
    }
  },
})
