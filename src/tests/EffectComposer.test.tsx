import { createRoot } from '@react-three/fiber'
import {
  BlendFunction,
  ColorAverageEffect,
  DepthDownsamplingPass,
  Effect,
  EffectAttribute,
  EffectComposer as EffectComposerImpl,
  EffectPass,
  NormalPass,
  RenderPass,
} from 'postprocessing'
import * as React from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EffectComposer } from '../EffectComposer'
import { EffectGroup } from '../EffectGroup'
import { ColorAverage } from '../effects/ColorAverage'
import { wrapEffect } from '../wrapEffect'
import { EFFECT_SHADER, flush, root, strict, waitForComposer, waitForEffects, waitForNewComposer } from './test-utils'

class EffectA extends Effect {
  constructor() {
    super('EffectA', EFFECT_SHADER)
  }
}

class EffectB extends Effect {
  constructor() {
    super('EffectB', EFFECT_SHADER)
  }
}

class EffectC extends Effect {
  constructor() {
    super('EffectC', EFFECT_SHADER)
  }
}

class ConvolutionEffect extends Effect {
  constructor() {
    super('ConvolutionEffect', EFFECT_SHADER, { attributes: EffectAttribute.CONVOLUTION })
  }
}

class ConvolutionEffectTwo extends Effect {
  constructor() {
    super('ConvolutionEffectTwo', EFFECT_SHADER, { attributes: EffectAttribute.CONVOLUTION })
  }
}

const MAIN_UV_SHADER = `
void mainUv(inout vec2 uv) {
  uv += 0.0;
}
${EFFECT_SHADER}
`

class MainUvEffect extends Effect {
  constructor() {
    super('MainUvEffect', MAIN_UV_SHADER)
  }
}

const WrappedEffectA = wrapEffect(EffectA)
const WrappedEffectB = wrapEffect(EffectB)
const WrappedEffectC = wrapEffect(EffectC)
const WrappedConvolutionEffect = wrapEffect(ConvolutionEffect)
const WrappedConvolutionEffectTwo = wrapEffect(ConvolutionEffectTwo)
const WrappedMainUvEffect = wrapEffect(MainUvEffect)

afterEach(async () => {
  await React.act(async () => {
    root.render(null)
  })
})

describe('EffectComposer', () => {
  describe('registration and composition', () => {
    it('merges wrapped effects into a single EffectPass', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA />
            <WrappedEffectB />
            <WrappedEffectC />
          </EffectComposer>
        )
      )

      const composer = await waitForComposer(ref)

      expect(composer.passes).toHaveLength(2)
      expect(composer.passes[0]).toBeInstanceOf(RenderPass)
      expect(composer.passes[1]).toBeInstanceOf(EffectPass)

      const effects = await waitForEffects(ref, 3)

      expect(effects[0]).toBeInstanceOf(EffectA)
      expect(effects[1]).toBeInstanceOf(EffectB)
      expect(effects[2]).toBeInstanceOf(EffectC)
    })

    it('preserves registration order on initial mount', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectC />
            <WrappedEffectA />
            <WrappedEffectB />
            <ColorAverage />
          </EffectComposer>
        )
      )

      const effects = await waitForEffects(ref, 4)

      expect(effects[0]).toBeInstanceOf(EffectC)
      expect(effects[1]).toBeInstanceOf(EffectA)
      expect(effects[2]).toBeInstanceOf(EffectB)
      expect(effects[3]).toBeInstanceOf(ColorAverageEffect)
    })

    it('keeps JSX registration order after the child list changes', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectC />
            <WrappedEffectA />
          </EffectComposer>
        )
      )

      let effects = await waitForEffects(ref, 2)

      expect(effects[0]).toBeInstanceOf(EffectC)
      expect(effects[1]).toBeInstanceOf(EffectA)

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectB />
            <WrappedEffectC />
          </EffectComposer>
        )
      )

      effects = await waitForEffects(ref, 2)

      expect(effects[0]).toBeInstanceOf(EffectB)
      expect(effects[1]).toBeInstanceOf(EffectC)
    })

    it('reorders effects when children swap positions in JSX, identity preserved via key', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA key="a" />
            <WrappedEffectB key="b" />
          </EffectComposer>
        )
      )

      let effects = await waitForEffects(ref, 2)
      expect(effects[0]).toBeInstanceOf(EffectA)
      expect(effects[1]).toBeInstanceOf(EffectB)

      const [firstA, firstB] = effects

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectB key="b" />
            <WrappedEffectA key="a" />
          </EffectComposer>
        )
      )

      effects = await waitForEffects(ref, 2)

      expect(effects[0]).toBeInstanceOf(EffectB)
      expect(effects[1]).toBeInstanceOf(EffectA)
      // same underlying instances, just reordered — not a remount
      expect(effects[0]).toBe(firstB)
      expect(effects[1]).toBe(firstA)
    })

    it('keeps an effect in its slot when its instance is recreated via a prop-driven arg change', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      class MiddleEffect extends Effect {
        value: number
        constructor({ value = 0 }: { value?: number } = {}) {
          super('MiddleEffect', EFFECT_SHADER)
          this.value = value
        }
      }
      const WrappedMiddle = wrapEffect(MiddleEffect)

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA />
            <WrappedMiddle value={1} />
            <WrappedEffectC />
          </EffectComposer>
        )
      )

      let effects = await waitForEffects(ref, 3)
      expect(effects[0]).toBeInstanceOf(EffectA)
      expect(effects[1]).toBeInstanceOf(MiddleEffect)
      expect(effects[2]).toBeInstanceOf(EffectC)

      const firstMiddle = effects[1]

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA />
            <WrappedMiddle value={2} />
            <WrappedEffectC />
          </EffectComposer>
        )
      )

      effects = await waitForEffects(ref, 3)

      expect(effects[0]).toBeInstanceOf(EffectA)
      expect(effects[1]).toBeInstanceOf(MiddleEffect)
      expect(effects[1]).not.toBe(firstMiddle) // recreated, new instance
      expect((effects[1] as InstanceType<typeof MiddleEffect>).value).toBe(2)
      expect(effects[2]).toBeInstanceOf(EffectC)
    })

    it('removes only the unmounted effect', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA />
            <WrappedEffectB />
          </EffectComposer>
        )
      )

      await waitForEffects(ref, 2)

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectB />
          </EffectComposer>
        )
      )

      const effects = await waitForEffects(ref, 1)

      expect(effects[0]).toBeInstanceOf(EffectB)
    })

    it('accepts conditionally-rendered children via `condition && <Effect/>` without a type cast', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      // A function keeps TS from narrowing `show` to a literal, which would hide a too-narrow children type
      const shouldShow = (value: boolean): boolean => value

      await React.act(async () =>
        root.render(<EffectComposer ref={ref}>{shouldShow(false) && <WrappedEffectA />}</EffectComposer>)
      )

      await flush()

      expect(ref.current!.passes.filter((p) => p instanceof EffectPass)).toHaveLength(0)

      await React.act(async () =>
        root.render(<EffectComposer ref={ref}>{shouldShow(true) && <WrappedEffectA />}</EffectComposer>)
      )

      const effects = await waitForEffects(ref, 1)

      expect(effects[0]).toBeInstanceOf(EffectA)
    })

    it('recreates the composer when the camera changes and keeps effects', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      const cameraA = new THREE.PerspectiveCamera()
      const cameraB = new THREE.PerspectiveCamera()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref} camera={cameraA}>
            <WrappedEffectA />
          </EffectComposer>
        )
      )

      const first = await waitForComposer(ref)

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref} camera={cameraB}>
            <WrappedEffectA />
          </EffectComposer>
        )
      )

      const second = await waitForComposer(ref)

      expect(second).not.toBe(first)

      const effects = await waitForEffects(ref, 1)

      expect(effects[0]).toBeInstanceOf(EffectA)
    })
  })

  describe('autoRenderToScreen', () => {
    it('defaults to true, with the last pass rendering to screen', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA />
          </EffectComposer>
        )
      )

      const composer = await waitForComposer(ref)
      expect(composer.autoRenderToScreen).toBe(true)
      expect(composer.passes.at(-1)?.renderToScreen).toBe(true)
    })

    it('applies false at mount, with no pass rendering to screen', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref} autoRenderToScreen={false}>
            <WrappedEffectA />
          </EffectComposer>
        )
      )

      const composer = await waitForComposer(ref)
      expect(composer.autoRenderToScreen).toBe(false)
      expect(composer.passes.at(-1)?.renderToScreen).toBe(false)
    })

    // autoRenderToScreen is only read in addPass(), so existing passes keep the old value.
    // Recreating the composer re-adds every pass with the new flag.
    it('recreates the composer when autoRenderToScreen changes, with the new last pass matching it', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref} autoRenderToScreen={false}>
            <WrappedEffectA />
          </EffectComposer>
        )
      )

      const first = await waitForComposer(ref)
      expect(first.passes.at(-1)?.renderToScreen).toBe(false)

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref} autoRenderToScreen={true}>
            <WrappedEffectA />
          </EffectComposer>
        )
      )

      const second = await waitForNewComposer(ref, first)
      expect(second.autoRenderToScreen).toBe(true)
      expect(second.passes.at(-1)?.renderToScreen).toBe(true)
    })
  })

  describe('renderPass', () => {
    it('adds a plain RenderPass as the first pass by default', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA />
          </EffectComposer>
        )
      )

      const composer = await waitForComposer(ref)
      expect(composer.passes[0]).toBeInstanceOf(RenderPass)
    })

    it('uses a custom factory instead of the default RenderPass, called with the resolved scene/camera', async () => {
      class CustomRenderPass extends RenderPass {}
      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera()
      const factory = vi.fn((s: THREE.Scene, c: THREE.Camera) => new CustomRenderPass(s, c))
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref} scene={scene} camera={camera} renderPass={factory}>
            <WrappedEffectA />
          </EffectComposer>
        )
      )

      const composer = await waitForComposer(ref)
      expect(composer.passes[0]).toBeInstanceOf(CustomRenderPass)
      expect(factory).toHaveBeenCalledWith(scene, camera)
    })

    // Not a postprocessing constructor option (it's this library's own prop),
    // but the pass it produces is only ever added once, at construction -
    // same treatment as depthBuffer/multisampling/autoRenderToScreen above.
    it('recreates the composer when renderPass changes', async () => {
      class CustomRenderPass extends RenderPass {}
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA />
          </EffectComposer>
        )
      )

      const first = await waitForComposer(ref)
      expect(first.passes[0]).toBeInstanceOf(RenderPass)
      expect(first.passes[0]).not.toBeInstanceOf(CustomRenderPass)

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref} renderPass={(s, c) => new CustomRenderPass(s, c)}>
            <WrappedEffectA />
          </EffectComposer>
        )
      )

      const second = await waitForNewComposer(ref, first)
      expect(second.passes[0]).toBeInstanceOf(CustomRenderPass)
    })
  })

  describe('mergeMode', () => {
    it("'auto' (default) merges a convolution effect with its non-convolution neighbors into one EffectPass", async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA />
            <WrappedConvolutionEffect />
            <WrappedEffectB />
            <WrappedEffectC />
          </EffectComposer>
        )
      )

      const composer = await waitForComposer(ref)
      const effectPasses = composer.passes.filter((pass) => pass instanceof EffectPass)
      expect(effectPasses).toHaveLength(1)
      // @ts-expect-error - `effects` isn't part of the public Pass typing
      expect(effectPasses[0].effects).toHaveLength(4)
    })

    it("'auto' still splits into separate passes rather than merging two convolution effects together", async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA />
            <WrappedConvolutionEffect />
            <WrappedConvolutionEffectTwo />
            <WrappedEffectB />
          </EffectComposer>
        )
      )

      const composer = await waitForComposer(ref)
      const effectPasses = composer.passes.filter((pass) => pass instanceof EffectPass)
      // [A, ConvolutionEffect] | [ConvolutionEffectTwo, B] - never both convolutions in one pass
      expect(effectPasses).toHaveLength(2)
      // @ts-expect-error - `effects` isn't part of the public Pass typing
      const firstEffects = effectPasses[0].effects as Effect[]
      // @ts-expect-error - `effects` isn't part of the public Pass typing
      const secondEffects = effectPasses[1].effects as Effect[]
      expect(firstEffects.filter((e) => e instanceof ConvolutionEffect || e instanceof ConvolutionEffectTwo)).toHaveLength(1)
      expect(secondEffects.filter((e) => e instanceof ConvolutionEffect || e instanceof ConvolutionEffectTwo)).toHaveLength(1)
    })

    it("'auto' splits a mainUv effect and a convolution effect into separate passes (mainUv first)", async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedMainUvEffect />
            <WrappedConvolutionEffect />
          </EffectComposer>
        )
      )

      const composer = await waitForComposer(ref)
      expect(composer.passes.filter((pass) => pass instanceof EffectPass)).toHaveLength(2)
    })

    it("'auto' splits a mainUv effect and a convolution effect into separate passes (convolution first)", async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedConvolutionEffect />
            <WrappedMainUvEffect />
          </EffectComposer>
        )
      )

      const composer = await waitForComposer(ref)
      expect(composer.passes.filter((pass) => pass instanceof EffectPass)).toHaveLength(2)
    })

    it("'all' throws at render time if that removes 'auto'-only protection against merging a mainUv effect with a convolution effect", async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await expect(
        React.act(async () =>
          root.render(
            <EffectComposer ref={ref} mergeMode="all">
              <WrappedMainUvEffect />
              <WrappedConvolutionEffect />
            </EffectComposer>
          )
        )
      ).rejects.toThrow('Effects that transform UVs are incompatible with convolution effects')
    })

    it("'all' merges even a single convolution effect with neighbors, same as 'auto'", async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref} mergeMode="all">
            <WrappedEffectA />
            <WrappedConvolutionEffect />
            <WrappedEffectB />
          </EffectComposer>
        )
      )

      const composer = await waitForComposer(ref)
      const effectPasses = composer.passes.filter((pass) => pass instanceof EffectPass)
      expect(effectPasses).toHaveLength(1)
      // @ts-expect-error - `effects` isn't part of the public Pass typing
      expect(effectPasses[0].effects).toHaveLength(3)
    })

    // 'all' has no guard against two convolution effects in one pass, unlike 'auto'
    it("'all' throws at render time if that removes 'auto'-only protection against merging two convolution effects", async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await expect(
        React.act(async () =>
          root.render(
            <EffectComposer ref={ref} mergeMode="all">
              <WrappedEffectA />
              <WrappedConvolutionEffect />
              <WrappedConvolutionEffectTwo />
              <WrappedEffectB />
            </EffectComposer>
          )
        )
      ).rejects.toThrow('Convolution effects cannot be merged')
    })

    it("'none' gives every effect its own EffectPass, even non-convolution ones", async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref} mergeMode="none">
            <WrappedEffectA />
            <WrappedEffectB />
            <WrappedEffectC />
          </EffectComposer>
        )
      )

      const composer = await waitForComposer(ref)
      expect(composer.passes.filter((pass) => pass instanceof EffectPass)).toHaveLength(3)
    })

    it('rebuilds passes (without recreating the composer) when mergeMode changes', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref} mergeMode="none">
            <WrappedEffectA />
            <WrappedConvolutionEffect />
            <WrappedEffectB />
          </EffectComposer>
        )
      )

      const composer = await waitForComposer(ref)
      expect(composer.passes.filter((pass) => pass instanceof EffectPass)).toHaveLength(3)

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref} mergeMode="auto">
            <WrappedEffectA />
            <WrappedConvolutionEffect />
            <WrappedEffectB />
          </EffectComposer>
        )
      )
      await flush()

      expect(await waitForComposer(ref)).toBe(composer)
      expect(composer.passes.filter((pass) => pass instanceof EffectPass)).toHaveLength(1)
    })
  })

  describe('cleanup and disposal', () => {
    it('unregisters effects and clears the ref on full unmount', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA />
          </EffectComposer>
        )
      )

      await waitForComposer(ref)
      expect(ref.current!.passes).toHaveLength(2)

      await React.act(async () => root.render(null))

      expect(ref.current).toBe(null)
    })

    it('does not leak composer instances in StrictMode', async () => {
      const disposeSpy = vi.spyOn(EffectComposerImpl.prototype, 'dispose')
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          strict(
            <EffectComposer ref={ref}>
              <WrappedEffectA />
            </EffectComposer>
          )
        )
      )

      await waitForComposer(ref)

      await React.act(async () => {
        root.render(null)
      })

      expect(disposeSpy).toHaveBeenCalled()

      disposeSpy.mockRestore()
    })

    it('removes passes before disposing the composer, not after', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      const removePassSpy = vi.spyOn(EffectComposerImpl.prototype, 'removePass')
      const disposeSpy = vi.spyOn(EffectComposerImpl.prototype, 'dispose')

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA />
            <WrappedEffectB />
          </EffectComposer>
        )
      )

      await waitForEffects(ref, 2)

      removePassSpy.mockClear()
      disposeSpy.mockClear()

      await React.act(async () => {
        root.render(null)
      })

      expect(removePassSpy).toHaveBeenCalled()
      expect(disposeSpy).toHaveBeenCalled()

      const lastRemovePassOrder = Math.max(...removePassSpy.mock.invocationCallOrder)
      const disposeOrder = disposeSpy.mock.invocationCallOrder[0]

      expect(lastRemovePassOrder).toBeLessThan(disposeOrder)

      removePassSpy.mockRestore()
      disposeSpy.mockRestore()
    })

    it('disposes a discarded EffectPass wrapper\'s own material on rebuild, without disposing the effects it wrapped', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () => root.render(<EffectComposer ref={ref}><WrappedEffectA /></EffectComposer>))
      const composer = await waitForComposer(ref)
      await waitForEffects(ref, 1)

      const firstPass = composer.passes.find((p) => p instanceof EffectPass) as EffectPass
      const materialDisposeSpy = vi.spyOn(firstPass.fullscreenMaterial, 'dispose')
      const effectDisposeSpy = vi.spyOn(EffectA.prototype, 'dispose')

      // Changing the node list forces a rebuild: buildPasses always
      // constructs a brand new EffectPass, discarding the old wrapper.
      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA />
            <WrappedEffectB />
          </EffectComposer>
        )
      )
      await flush()

      const secondPass = composer.passes.find((p) => p instanceof EffectPass) as EffectPass
      expect(secondPass).not.toBe(firstPass)
      expect(materialDisposeSpy).toHaveBeenCalledTimes(1)
      expect(effectDisposeSpy).not.toHaveBeenCalled()

      materialDisposeSpy.mockRestore()
      effectDisposeSpy.mockRestore()
    })

    it('detaches a discarded EffectPass\'s change listener from the effect it wrapped, so it no longer reacts to it', async () => {
      const ref = React.createRef<EffectComposerImpl>()
      const effectRef = React.createRef<EffectA>()

      await React.act(async () => root.render(<EffectComposer ref={ref}><WrappedEffectA ref={effectRef} /></EffectComposer>))
      const composer = await waitForComposer(ref)
      await waitForEffects(ref, 1)

      const firstPass = composer.passes.find((p) => p instanceof EffectPass) as EffectPass
      const recompileSpy = vi.spyOn(firstPass, 'recompile')

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA ref={effectRef} />
            <WrappedEffectB />
          </EffectComposer>
        )
      )
      await flush()

      const secondPass = composer.passes.find((p) => p instanceof EffectPass) as EffectPass
      expect(secondPass).not.toBe(firstPass)

      // The same effect instance survived the rebuild - firing its own
      // 'change' event should only reach whatever pass currently wraps it,
      // not the discarded one still listening from before.
      effectRef.current!.dispatchEvent({ type: 'change' })

      expect(recompileSpy).not.toHaveBeenCalled()

      recompileSpy.mockRestore()
    })

    it('leaves a user-provided EffectPass (rendered directly as a child) untouched across a rebuild', async () => {
      const ref = React.createRef<EffectComposerImpl>()
      const camera = new THREE.PerspectiveCamera()
      const userEffect = new EffectC()
      const userPass = new EffectPass(camera, userEffect)

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA />
            <primitive object={userPass} />
          </EffectComposer>
        )
      )
      const composer = await waitForComposer(ref)
      await waitForEffects(ref, 1)
      expect(composer.passes).toContain(userPass)

      // Forces a rebuild (node list changes) - buildPasses only ever
      // constructs a *new* EffectPass for Effect children; userPass is
      // passed through unchanged via the plain-Pass branch.
      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA />
            <WrappedEffectB />
            <primitive object={userPass} />
          </EffectComposer>
        )
      )
      await flush()

      expect(composer.passes).toContain(userPass)
      // @ts-expect-error - `effects` isn't part of the public Pass typing
      expect(userPass.effects).toEqual([userEffect])

      await React.act(async () => root.render(null))
    })

    it('disposes the final EffectPass wrapper\'s material on full unmount too (composer.dispose has nothing left to dispose by then)', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () => root.render(<EffectComposer ref={ref}><WrappedEffectA /></EffectComposer>))
      const composer = await waitForComposer(ref)
      await waitForEffects(ref, 1)

      const pass = composer.passes.find((p) => p instanceof EffectPass) as EffectPass
      const materialDisposeSpy = vi.spyOn(pass.fullscreenMaterial, 'dispose')

      await React.act(async () => root.render(null))

      expect(materialDisposeSpy).toHaveBeenCalled()

      materialDisposeSpy.mockRestore()
    })

    it('disposes exactly as many composers as it constructs, across repeated prop changes', async () => {
      const ref = React.createRef<EffectComposerImpl>()
      const disposeSpy = vi.spyOn(EffectComposerImpl.prototype, 'dispose')
      const seenInstances = new Set<EffectComposerImpl>()
      const cycles = 20

      for (let i = 0; i < cycles; i++) {
        await React.act(async () =>
          root.render(
            <EffectComposer ref={ref} multisampling={i % 2 === 0 ? 0 : 16}>
              <WrappedEffectA />
            </EffectComposer>
          )
        )
        seenInstances.add(await waitForComposer(ref))
      }

      await React.act(async () => root.render(null))

      expect(seenInstances.size).toBe(cycles)
      expect(disposeSpy).toHaveBeenCalledTimes(cycles)

      disposeSpy.mockRestore()
    })

    it('does not dispose a still-in-use effect when a composer-level prop (multisampling) recreates the composer', async () => {
      const ref = React.createRef<EffectComposerImpl>()
      const effectRef = React.createRef<EffectA>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref} multisampling={0}>
            <WrappedEffectA ref={effectRef} />
          </EffectComposer>
        )
      )
      const firstComposer = await waitForComposer(ref)
      await waitForEffects(ref, 1)
      const effect = effectRef.current
      expect(effect).toBeTruthy()

      const effectDisposeSpy = vi.spyOn(EffectA.prototype, 'dispose')

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref} multisampling={4}>
            <WrappedEffectA ref={effectRef} />
          </EffectComposer>
        )
      )
      const secondComposer = await waitForNewComposer(ref, firstComposer)
      await flush()

      expect(secondComposer).not.toBe(firstComposer)
      expect(effectRef.current).toBe(effect)
      expect(effectDisposeSpy).not.toHaveBeenCalled()
      expect(secondComposer.passes.some((p) => p instanceof EffectPass)).toBe(true)

      effectDisposeSpy.mockRestore()
    })

    it('does not dispose a user-provided pass or its effects when a composer-level prop recreates the composer', async () => {
      const ref = React.createRef<EffectComposerImpl>()
      const userEffect = new EffectC()
      const userPass = new EffectPass(new THREE.PerspectiveCamera(), userEffect)
      const passDisposeSpy = vi.spyOn(userPass, 'dispose')
      const effectDisposeSpy = vi.spyOn(userEffect, 'dispose')

      const render = (multisampling: number) =>
        root.render(
          <EffectComposer ref={ref} multisampling={multisampling}>
            <primitive object={userPass} />
          </EffectComposer>
        )

      await React.act(async () => render(0))
      const firstComposer = await waitForComposer(ref)
      await flush()
      expect(firstComposer.passes).toContain(userPass)

      await React.act(async () => render(4))
      const secondComposer = await waitForNewComposer(ref, firstComposer)
      await flush()

      expect(secondComposer.passes).toContain(userPass)
      expect(passDisposeSpy).not.toHaveBeenCalled()
      expect(effectDisposeSpy).not.toHaveBeenCalled()
    })

    it("keeps an EffectGroup's effects alive and still wired to its pass when a composer-level prop recreates the composer", async () => {
      const ref = React.createRef<EffectComposerImpl>()
      const groupRef = React.createRef<EffectPass>()
      const effect = new EffectA()
      const effectDisposeSpy = vi.spyOn(effect, 'dispose')

      const render = (multisampling: number) =>
        root.render(
          <EffectComposer ref={ref} multisampling={multisampling}>
            <EffectGroup ref={groupRef}>
              <primitive object={effect} />
            </EffectGroup>
          </EffectComposer>
        )

      await React.act(async () => render(0))
      const firstComposer = await waitForComposer(ref)
      await waitForEffects(ref, 1)
      const pass = groupRef.current!

      await React.act(async () => render(4))
      const secondComposer = await waitForNewComposer(ref, firstComposer)
      await flush()

      expect(secondComposer.passes).toContain(pass)
      expect(effectDisposeSpy).not.toHaveBeenCalled()
      // @ts-expect-error - `listener` isn't part of the public EffectPass typing
      expect(effect.hasEventListener('change', pass.listener)).toBe(true)
    })

    it('disposes a hand-constructed effect exactly once on unmount', async () => {
      const disposeSpy = vi.spyOn(ColorAverageEffect.prototype, 'dispose')
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA />
            <ColorAverage />
          </EffectComposer>
        )
      )

      await waitForComposer(ref)
      await React.act(async () => root.render(null))

      expect(disposeSpy).toHaveBeenCalledTimes(1)
      disposeSpy.mockRestore()
    })

    it('keeps a single ColorAverage instance across repeated blendFunction changes and disposes it exactly once (blendFunction is live, not construction-only)', async () => {
      const disposeSpy = vi.spyOn(ColorAverageEffect.prototype, 'dispose')
      const ref = React.createRef<ColorAverageEffect>()
      const seenInstances = new Set<ColorAverageEffect>()
      const cycles = 20

      try {
        for (let i = 0; i < cycles; i++) {
          await React.act(async () =>
            root.render(
              <EffectComposer>
                <ColorAverage ref={ref} blendFunction={i % 2 === 0 ? BlendFunction.NORMAL : BlendFunction.ADD} />
              </EffectComposer>
            )
          )
          await flush()
          if (ref.current) seenInstances.add(ref.current)
        }

        await React.act(async () => root.render(null))

        expect(seenInstances.size).toBe(1)
        expect(disposeSpy).toHaveBeenCalledTimes(1)
      } finally {
        disposeSpy.mockRestore()
      }
    })

    it('disposes every ColorAverage instance seen, even across StrictMode\'s mount/cleanup/mount cycle', async () => {
      const disposedNodes: ColorAverageEffect[] = []
      const seenInstances = new Set<ColorAverageEffect>()
      const disposeSpy = vi.spyOn(ColorAverageEffect.prototype, 'dispose').mockImplementation(function (
        this: ColorAverageEffect
      ) {
        disposedNodes.push(this)
      })

      try {
        const ref = React.createRef<ColorAverageEffect>()
        for (let i = 0; i < 20; i++) {
          await React.act(async () =>
            root.render(
              strict(
                <EffectComposer>
                  <ColorAverage ref={ref} blendFunction={i % 2 === 0 ? BlendFunction.NORMAL : BlendFunction.ADD} />
                </EffectComposer>
              )
            )
          )
          await flush()
          if (ref.current) seenInstances.add(ref.current)
        }
        await React.act(async () => root.render(null))

        // dispose() is idempotent (just event-firing / shallow property
        // disposal, no internal state), so StrictMode calling it more than
        // once per instance is fine - this only checks nothing leaked.
        const disposedSet = new Set(disposedNodes)
        for (const instance of seenInstances) {
          expect(disposedSet.has(instance)).toBe(true)
        }
      } finally {
        disposeSpy.mockRestore()
      }
    })
  })

  describe('renderer state restoration', () => {
    it('restores autoClear to its previous value once the composer is fully unmounted', async () => {
      const gl = root.render(null).getState().gl
      gl.autoClear = true // known baseline, independent of whatever earlier tests in this file left behind

      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA />
          </EffectComposer>
        )
      )

      await waitForComposer(ref)
      expect(gl.autoClear).toBe(false)

      await React.act(async () => root.render(null))

      expect(gl.autoClear).toBe(true)
    })

    it('keeps autoClear disabled while a sibling composer on the same renderer is still mounted, regardless of unmount order', async () => {
      const gl = root.render(null).getState().gl
      gl.autoClear = true

      const refA = React.createRef<EffectComposerImpl>()
      const refB = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <>
            <EffectComposer key="a" ref={refA}>
              <WrappedEffectA />
            </EffectComposer>
            <EffectComposer key="b" ref={refB}>
              <WrappedEffectB />
            </EffectComposer>
          </>
        )
      )

      await waitForComposer(refA)
      await waitForComposer(refB)
      expect(gl.autoClear).toBe(false)

      // Unmount only "a" - "b" still needs autoClear off. Keys stop React from reusing "a" in place.
      await React.act(async () =>
        root.render(
          <EffectComposer key="b" ref={refB}>
            <WrappedEffectB />
          </EffectComposer>
        )
      )

      expect(gl.autoClear).toBe(false)

      // Now the last one goes too - only now should it actually restore.
      await React.act(async () => root.render(null))

      expect(gl.autoClear).toBe(true)
    })

    it('restores toneMapping to its previous value once the composer is fully unmounted', async () => {
      const gl = root.render(null).getState().gl
      gl.toneMapping = THREE.ACESFilmicToneMapping // known baseline, distinct from NoToneMapping

      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA />
          </EffectComposer>
        )
      )

      await waitForComposer(ref)
      expect(gl.toneMapping).toBe(THREE.NoToneMapping)

      await React.act(async () => root.render(null))

      expect(gl.toneMapping).toBe(THREE.ACESFilmicToneMapping)
    })

    it('keeps toneMapping disabled while a sibling composer on the same renderer is still mounted, regardless of unmount order', async () => {
      const gl = root.render(null).getState().gl
      gl.toneMapping = THREE.ACESFilmicToneMapping

      const refA = React.createRef<EffectComposerImpl>()
      const refB = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <>
            <EffectComposer key="a" ref={refA}>
              <WrappedEffectA />
            </EffectComposer>
            <EffectComposer key="b" ref={refB}>
              <WrappedEffectB />
            </EffectComposer>
          </>
        )
      )

      await waitForComposer(refA)
      await waitForComposer(refB)
      expect(gl.toneMapping).toBe(THREE.NoToneMapping)

      // Unmount the first composer only - the second still relies on
      // toneMapping staying off, so this must not restore it yet.
      await React.act(async () =>
        root.render(
          <EffectComposer key="b" ref={refB}>
            <WrappedEffectB />
          </EffectComposer>
        )
      )

      expect(gl.toneMapping).toBe(THREE.NoToneMapping)

      // Now the last one goes too - only now should it actually restore.
      await React.act(async () => root.render(null))

      expect(gl.toneMapping).toBe(THREE.ACESFilmicToneMapping)
    })

    it('does not clobber a manual autoClear change made while the composer was mounted', async () => {
      const gl = root.render(null).getState().gl
      // Baseline false so restoring it and keeping the manual change below are distinguishable
      gl.autoClear = false

      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA />
          </EffectComposer>
        )
      )

      await waitForComposer(ref)
      expect(gl.autoClear).toBe(false)

      // Something outside this component takes manual control while the
      // composer happens to still be mounted - a deliberate, more current
      // intent than whatever we captured before mount.
      gl.autoClear = true

      await React.act(async () => root.render(null))

      // Must stay what the manual override set it to, not get silently
      // reset back to the pre-mount value we originally captured (false).
      expect(gl.autoClear).toBe(true)
    })

    it('does not clobber a manual toneMapping change made while the composer was mounted', async () => {
      const gl = root.render(null).getState().gl
      gl.toneMapping = THREE.ACESFilmicToneMapping

      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA />
          </EffectComposer>
        )
      )

      await waitForComposer(ref)
      expect(gl.toneMapping).toBe(THREE.NoToneMapping)

      gl.toneMapping = THREE.ReinhardToneMapping

      await React.act(async () => root.render(null))

      expect(gl.toneMapping).toBe(THREE.ReinhardToneMapping)
    })
  })

  describe('StrictMode', () => {
    it('preserves effects after the StrictMode fake-unmount/remount cycle', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          strict(
            <EffectComposer ref={ref}>
              <WrappedEffectA />
            </EffectComposer>
          )
        )
      )

      const firstComposer = await waitForComposer(ref)
      const effects = await waitForEffects(ref, 1)

      expect(firstComposer).toBeTruthy()
      expect(effects[0]).toBeInstanceOf(EffectA)

      await flush()

      const secondComposer = ref.current

      expect(secondComposer).toBeTruthy()
      expect(secondComposer!.passes).toHaveLength(2)

      const secondEffects = await waitForEffects(ref, 1)

      expect(secondEffects[0]).toBeInstanceOf(EffectA)
    })

    it('never creates duplicate EffectPass instances, including when effects are reduced', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          strict(
            <EffectComposer ref={ref}>
              <WrappedEffectA />
              <WrappedEffectB />
              <WrappedEffectC />
            </EffectComposer>
          )
        )
      )

      const composer = await waitForComposer(ref)
      const effects = await waitForEffects(ref, 3)

      expect(effects[0]).toBeInstanceOf(EffectA)
      expect(effects[1]).toBeInstanceOf(EffectB)
      expect(effects[2]).toBeInstanceOf(EffectC)
      expect(composer.passes.filter((p) => p instanceof EffectPass)).toHaveLength(1)

      await React.act(async () =>
        root.render(
          strict(
            <EffectComposer ref={ref}>
              <WrappedEffectA />
            </EffectComposer>
          )
        )
      )

      const reduced = await waitForEffects(ref, 1)

      expect(reduced[0]).toBeInstanceOf(EffectA)
      expect(composer.passes.filter((p) => p instanceof EffectPass)).toHaveLength(1)

      await React.act(async () => root.render(null))
      expect(ref.current).toBe(null)
    })
  })

  describe('composer recreation', () => {
    it('already has its EffectPass the instant the composer reference changes', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref} multisampling={4}>
            <WrappedEffectA />
          </EffectComposer>
        )
      )

      const firstComposer = await waitForComposer(ref)
      await waitForEffects(ref, 1)

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref} multisampling={8}>
            <WrappedEffectA />
          </EffectComposer>
        )
      )

      const secondComposer = await waitForNewComposer(ref, firstComposer)

      expect(secondComposer.passes.filter((p) => p instanceof EffectPass)).toHaveLength(1)
      // @ts-expect-error
      expect(secondComposer.passes.find((p) => p instanceof EffectPass)!.effects).toHaveLength(1)
    })

    it('preserves registration order across recreation with multiple effects', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref} multisampling={4}>
            <WrappedEffectC />
            <WrappedEffectA />
            <WrappedEffectB />
          </EffectComposer>
        )
      )

      const firstComposer = await waitForComposer(ref)
      await waitForEffects(ref, 3)

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref} multisampling={8}>
            <WrappedEffectC />
            <WrappedEffectA />
            <WrappedEffectB />
          </EffectComposer>
        )
      )

      const secondComposer = await waitForNewComposer(ref, firstComposer)
      // @ts-expect-error
      const effects = secondComposer.passes.find((p) => p instanceof EffectPass)!.effects

      expect(effects).toHaveLength(3)
      expect(effects[0]).toBeInstanceOf(EffectC)
      expect(effects[1]).toBeInstanceOf(EffectA)
      expect(effects[2]).toBeInstanceOf(EffectB)
    })

    it('enables normalPass/downSamplingPass synchronously on the new composer when effects are already registered', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref} multisampling={4} enableNormalPass resolutionScale={0.5}>
            <WrappedEffectA />
          </EffectComposer>
        )
      )

      const firstComposer = await waitForComposer(ref)
      await waitForEffects(ref, 1)

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref} multisampling={8} enableNormalPass resolutionScale={0.5}>
            <WrappedEffectA />
          </EffectComposer>
        )
      )

      const secondComposer = await waitForNewComposer(ref, firstComposer)

      const normalPass = secondComposer.passes.find((p) => p instanceof NormalPass)
      const downSamplingPass = secondComposer.passes.find((p) => p instanceof DepthDownsamplingPass)

      expect(normalPass).toBeTruthy()
      expect(downSamplingPass).toBeTruthy()
      expect(normalPass!.enabled).toBe(true)
      expect(downSamplingPass!.enabled).toBe(true)
    })

    it('leaves normalPass/downSamplingPass disabled when the composer is recreated before any effect has ever registered', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref} multisampling={4} enableNormalPass resolutionScale={0.5}>
            <></>
          </EffectComposer>
        )
      )

      const firstComposer = await waitForComposer(ref)

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref} multisampling={8} enableNormalPass resolutionScale={0.5}>
            <></>
          </EffectComposer>
        )
      )

      const secondComposer = await waitForNewComposer(ref, firstComposer)

      const normalPass = secondComposer.passes.find((p) => p instanceof NormalPass)
      const downSamplingPass = secondComposer.passes.find((p) => p instanceof DepthDownsamplingPass)

      expect(normalPass!.enabled).toBe(false)
      expect(downSamplingPass!.enabled).toBe(false)
      expect(secondComposer.passes.some((p) => p instanceof EffectPass)).toBe(false)
    })
  })

  describe('performance characteristics (documented, not enforced)', () => {
    it('rebuilds the EffectPass at most twice when mounting many effects at once', async () => {
      const addPassSpy = vi.spyOn(EffectComposerImpl.prototype, 'addPass')

      const ref = React.createRef<EffectComposerImpl>()
      const effectCount = 44

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            {Array.from({ length: effectCount }, (_, i) => (
              <WrappedEffectA key={i} />
            ))}
          </EffectComposer>
        )
      )

      await waitForEffects(ref, effectCount)

      const effectPassAddCalls = addPassSpy.mock.calls.filter(([pass]) => pass instanceof EffectPass).length

      // First mount settles over two rebuilds (detect change, bump version, rebuild), a one-time cost
      expect(effectPassAddCalls).toBeLessThanOrEqual(2)

      addPassSpy.mockRestore()
    })

    it('does not rebuild the EffectPass (or re-run EffectPass.initialize) on unrelated re-renders', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      const render = (tick: number) =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA />
            <group name={`tick-${tick}`} />
          </EffectComposer>
        )

      await React.act(async () => render(0))
      await waitForEffects(ref, 1)

      const addPassSpy = vi.spyOn(EffectComposerImpl.prototype, 'addPass')
      const initializeSpy = vi.spyOn(EffectPass.prototype, 'initialize')

      for (let t = 1; t <= 5; t++) {
        await React.act(async () => render(t))
        await flush()
      }

      expect(addPassSpy).not.toHaveBeenCalled()
      expect(initializeSpy).not.toHaveBeenCalled()

      addPassSpy.mockRestore()
      initializeSpy.mockRestore()
    })
  })

  describe('sizing', () => {
    // frameloop is 'never', so frames are advanced by hand. The GL context is mocked, so only
    // the sizing check runs, not the render. The test canvas has no layout, so give it a size
    const renderer = () => root.render(null).getState().gl

    beforeEach(() => renderer().setSize(640, 400, false))

    afterEach(() => {
      renderer().setPixelRatio(1)
      renderer().setSize(0, 0, false)
    })

    const mountSized = async () => {
      const ref = React.createRef<EffectComposerImpl>()
      const store = await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA />
          </EffectComposer>
        )
      )
      const composer = await waitForComposer(ref)
      vi.spyOn(composer, 'render').mockImplementation(() => {})
      const frame = () => React.act(async () => store.getState().advance(performance.now()))
      await frame()
      return { store, gl: store.getState().gl, composer, frame, setSize: vi.spyOn(composer, 'setSize') }
    }

    it('keeps its own size when another canvas draws before its composer is created', async () => {
      const { store: other } = await mountSized()
      const { gl: otherGl } = other.getState()
      otherGl.setSize(300, 200, false)

      const ref = React.createRef<EffectComposerImpl>()
      const secondRoot = createRoot({ ...otherGl.domElement })
      await secondRoot.configure({ frameloop: 'never', size: { width: 800, height: 600, top: 0, left: 0 } })

      // Layout effects run after render and before the effect that creates the composer
      const DrawOther = () => {
        React.useLayoutEffect(() => other.getState().advance(performance.now()), [])
        return null
      }

      const store = await React.act(async () =>
        secondRoot.render(
          <>
            <EffectComposer ref={ref}>
              <WrappedEffectA />
            </EffectComposer>
            <DrawOther />
          </>
        )
      )
      const composer = await waitForComposer(ref)

      expect(store.getState().gl.getSize(new THREE.Vector2()).toArray()).toEqual([800, 600])
      expect([composer.inputBuffer.width, composer.inputBuffer.height]).toEqual([800, 600])

      await React.act(async () => secondRoot.unmount())
    })

    it('does not resize the composer on frames where nothing changed', async () => {
      const { frame, setSize } = await mountSized()
      await frame()
      await frame()
      expect(setSize).not.toHaveBeenCalled()
    })

    it('resizes the composer when only the pixel ratio changes', async () => {
      const { gl, composer, frame, setSize } = await mountSized()
      const cssSize = gl.getSize(new THREE.Vector2())

      // What r3f's setDpr and drei's AdaptiveDpr do: the CSS size stays, the drawing buffer doesn't
      gl.setPixelRatio(2)
      await frame()

      expect(setSize).toHaveBeenCalledTimes(1)
      expect(setSize).toHaveBeenCalledWith(cssSize.width, cssSize.height)
      expect(composer.inputBuffer.width).toBe(cssSize.width * 2)
      expect(composer.inputBuffer.height).toBe(cssSize.height * 2)

      await frame()
      expect(setSize).toHaveBeenCalledTimes(1)
    })

    it('shrinks its buffers when the pixel ratio drops', async () => {
      // e.g. AdaptiveDpr regressing, or the window moving to a 1x display
      renderer().setPixelRatio(2)
      const { gl, composer, frame } = await mountSized()
      const cssSize = gl.getSize(new THREE.Vector2())
      expect(composer.inputBuffer.width).toBe(cssSize.width * 2)

      gl.setPixelRatio(1)
      await frame()

      expect(composer.inputBuffer.width).toBe(cssSize.width)
      expect(composer.outputBuffer.width).toBe(cssSize.width)
    })
  })

  describe('defaults', () => {
    it('uses 4 MSAA samples unless multisampling is set', async () => {
      const ref = React.createRef<EffectComposerImpl>()

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref}>
            <WrappedEffectA />
          </EffectComposer>
        )
      )
      const composer = await waitForComposer(ref)
      expect(composer.multisampling).toBe(4)

      await React.act(async () =>
        root.render(
          <EffectComposer ref={ref} multisampling={0}>
            <WrappedEffectA />
          </EffectComposer>
        )
      )
      const next = await waitForNewComposer(ref, composer)
      expect(next.multisampling).toBe(0)

      await React.act(async () => root.render(null))
    })
  })
})
