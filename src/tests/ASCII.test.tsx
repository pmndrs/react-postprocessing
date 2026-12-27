import { Effect, EffectAttribute } from 'postprocessing'
import * as React from 'react'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { EffectComposer } from '../EffectComposer'
import { ASCII } from '../effects/ASCII'
import { flush, root } from './test-utils'

// The character atlas is drawn on a canvas, which doesn't exist in the node test environment
beforeAll(() => {
  const context = { clearRect: () => {}, fillText: () => {} }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) })
})

afterAll(() => {
  vi.unstubAllGlobals()
})

describe('ASCII', () => {
  it('is a convolution effect, so merging it does not drop the effects before it', async () => {
    const ref = React.createRef<Effect>()

    await React.act(async () =>
      root.render(
        <EffectComposer>
          <ASCII ref={ref as React.Ref<any>} />
        </EffectComposer>
      )
    )
    await flush()
    expect(ref.current!.getAttributes() & EffectAttribute.CONVOLUTION).toBe(EffectAttribute.CONVOLUTION)

    await React.act(async () => root.render(null))
  })
})
