// Renderer 3D twin bằng Three.js — @vcs/web (P6.6.1 + P6.6.2 scene
// nhiều model/behaviors + P6.6.3 tương tác isolate/ẩn/đo/bookmark
// camera/label-hotspot sprite). File này CHỈ được dynamic import từ
// TwinView khi mở màn twin có scene (chunk twin-3d lazy, trần riêng
// check-bundle; shell/màn khác không tải three). Model byte từng
// instance đã validate phía server (GLB tự chứa, không external
// URI) — loader không tải mạng ngoài. Read-only: renderer chỉ tô
// màu/chọn node/áp behavior transform hiển thị tính từ sim time/tag
// (twin-core mirror), không ghi tag/lệnh. Dispose đầy đủ geometry/
// material/texture/renderer mọi instance khi đóng màn/đổi dự án.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { TwinResolvedNodeDto, TwinSceneDto, TwinVec3 } from '@vcs/schemas';
import {
  nextTwinQuality,
  twinCloneLocalTransform,
  twinComposeTransform,
  twinQuaternionFromEulerDeg,
  type TwinBehaviorNodeTransform,
  type TwinQuality,
  type TwinTrs,
} from './twin-core.js';
import { TWIN_LABEL_SPRITE } from '../ui/tokens.js';

export interface TwinSceneCallbacks {
  onPick: (nodeId: string) => void;
  onHover: (nodeId: string | null, clientX: number, clientY: number) => void;
  onStats: (fps: number, quality: TwinQuality, drawCalls: number) => void;
  onContextLost: () => void;
  /** Click ở chế độ đo: điểm giao trên model + node khớp nếu có. */
  onMeasurePoint?: (point: TwinVec3, nodeId: string | null) => void;
}

export interface TwinViewFilter {
  /** null/rỗng = không isolate node. */
  isolatedNodeIds: ReadonlySet<string> | null;
  hiddenNodeIds: ReadonlySet<string>;
  isolatedInstanceId: string | null;
}

export interface TwinCameraState {
  position: TwinVec3;
  target: TwinVec3;
  fov: number;
}

export interface TwinSceneHandle {
  setNodeColors: (colors: ReadonlyMap<string, string>) => void;
  /** Behavior transform/màu/nhãn đã tính tất định ở twin-core. */
  setBehaviorTransforms: (
    transforms: ReadonlyMap<string, TwinBehaviorNodeTransform>,
  ) => void;
  setSelected: (nodeId: string | null) => void;
  /** Isolate/ẩn-hiện node-instance (trạng thái xem, P6.6.3 Q1). */
  setViewFilter: (filter: TwinViewFilter) => void;
  setMeasureMode: (enabled: boolean) => void;
  setMeasurePoints: (a: TwinVec3 | null, b: TwinVec3 | null) => void;
  getCamera: () => TwinCameraState;
  setCamera: (camera: TwinCameraState) => void;
  getNodeWorldPosition: (nodeId: string) => TwinVec3 | null;
  dispose: () => void;
}

interface TintTarget {
  nodeId: string;
  materials: THREE.MeshStandardMaterial[];
  /** InstancedMesh + chỉ số + transform gốc khi node lặp geometry. */
  instanced?: {
    mesh: THREE.InstancedMesh;
    index: number;
    basePosition: THREE.Vector3;
    baseQuaternion: THREE.Quaternion;
    baseScale: THREE.Vector3;
  };
  object: THREE.Object3D;
  /** Góc/scale/vị trí gốc của object (behavior cộng/nhân lên trên). */
  baseRotation: THREE.Euler;
  baseScale: THREE.Vector3;
  basePosition: THREE.Vector3;
  instanceId: string;
}

function isMesh(object: THREE.Object3D): object is THREE.Mesh {
  return (object as THREE.Mesh).isMesh;
}

function cloneMaterials(object: THREE.Object3D): THREE.MeshStandardMaterial[] {
  const materials: THREE.MeshStandardMaterial[] = [];
  object.traverse((child) => {
    if (!isMesh(child)) return;
    const original = child.material;
    const list = Array.isArray(original) ? original : [original];
    const cloned = list.map((material) => {
      const standard =
        material instanceof THREE.MeshStandardMaterial
          ? material.clone()
          : new THREE.MeshStandardMaterial({
              color: (material as THREE.MeshBasicMaterial).color,
            });
      materials.push(standard);
      return standard;
    });
    child.material = Array.isArray(original) ? cloned : (cloned[0] as THREE.Material);
    child.castShadow = true;
    child.receiveShadow = true;
  });
  return materials;
}

function applyTransform(
  object: THREE.Object3D,
  node: TwinResolvedNodeDto,
  fallbackIndex: number,
): void {
  const position = node.transform?.position;
  if (position !== undefined) object.position.set(position[0], position[1], position[2]);
  else if (fallbackIndex > 0) object.position.x += fallbackIndex * 2.5;
  const rotation = node.transform?.rotationDeg;
  if (rotation !== undefined) {
    object.rotation.set(
      THREE.MathUtils.degToRad(rotation[0]),
      THREE.MathUtils.degToRad(rotation[1]),
      THREE.MathUtils.degToRad(rotation[2]),
    );
  }
  const scale = node.transform?.scale;
  if (scale !== undefined) object.scale.set(scale[0], scale[1], scale[2]);
}

/**
 * Mount scene twin vào container. Ném lỗi khi WebGL/parse model
 * hỏng — TwinView bắt và hiện fallback list + lý do (TWN-W003),
 * không màn trắng.
 */
export async function mountTwinScene(
  container: HTMLElement,
  dto: TwinSceneDto,
  modelBytesByInstance: ReadonlyMap<string, ArrayBuffer>,
  callbacks: TwinSceneCallbacks,
): Promise<TwinSceneHandle> {
  const sceneDef = dto.scene;
  if (sceneDef === undefined) throw new Error('twin scene DTO thiếu scene');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.setAttribute('data-testid', 'twin-canvas');
  renderer.domElement.setAttribute('aria-label', '3D twin canvas');
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(sceneDef.background);
  const camera = new THREE.PerspectiveCamera(
    sceneDef.camera.fov,
    1,
    0.1,
    1000,
  );
  camera.position.set(
    sceneDef.camera.position[0],
    sceneDef.camera.position[1],
    sceneDef.camera.position[2],
  );
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(
    sceneDef.camera.target[0],
    sceneDef.camera.target[1],
    sceneDef.camera.target[2],
  );
  controls.enableDamping = true;
  controls.update();

  scene.add(new THREE.AmbientLight(0xffffff, sceneDef.lights.ambient));
  const directional = new THREE.DirectionalLight(0xffffff, sceneDef.lights.directional);
  directional.position.set(
    sceneDef.lights.directionalPosition[0],
    sceneDef.lights.directionalPosition[1],
    sceneDef.lights.directionalPosition[2],
  );
  directional.castShadow = true;
  scene.add(directional);
  const grid = new THREE.GridHelper(20, 20, 0x9aa5b1, 0xcbd2da);
  grid.position.y = -0.01;
  scene.add(grid);

  const loader = new GLTFLoader();
  // Chỉ số object GLB theo (instance, tên): node binding trỏ đúng
  // instance của nó, tên trùng giữa các model không lẫn nhau.
  const byInstanceName = new Map<string, Map<string, THREE.Object3D>>();
  const cleanupMountFailure = (): void => {
    controls.dispose();
    scene.traverse((object) => {
      if (isMesh(object)) {
        object.geometry.dispose();
        const list = Array.isArray(object.material)
          ? object.material
          : [object.material];
        for (const material of list) {
          for (const value of Object.values(material)) {
            if ((value as THREE.Texture | null)?.isTexture === true) {
              (value as THREE.Texture).dispose();
            }
          }
          material.dispose();
        }
      }
    });
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  };
  try {
    for (const inst of sceneDef.models) {
      const bytes = modelBytesByInstance.get(inst.id);
      if (bytes === undefined) {
        throw new Error(`thiếu byte GLB instance '${inst.id}'`);
      }
      const gltf = await loader.parseAsync(bytes, '');
      const group = new THREE.Group();
      group.name = `twin-instance:${inst.id}`;
      group.position.set(
        inst.transform.position[0],
        inst.transform.position[1],
        inst.transform.position[2],
      );
      group.rotation.set(
        THREE.MathUtils.degToRad(inst.transform.rotationDeg[0]),
        THREE.MathUtils.degToRad(inst.transform.rotationDeg[1]),
        THREE.MathUtils.degToRad(inst.transform.rotationDeg[2]),
      );
      group.scale.set(
        inst.transform.scale[0],
        inst.transform.scale[1],
        inst.transform.scale[2],
      );
      group.add(gltf.scene);
      scene.add(group);
      const byName = new Map<string, THREE.Object3D>();
      gltf.scene.traverse((object) => {
        if (object.name !== '' && !byName.has(object.name)) {
          byName.set(object.name, object);
        }
      });
      byInstanceName.set(inst.id, byName);
    }
  } catch (err) {
    // Mount hỏng (một instance parse lỗi) không để lại canvas/WebGL
    // context treo: đóng màn/thử lại nhiều lần không cạn context.
    cleanupMountFailure();
    throw err;
  }

  // Nhóm node lặp cùng modelNode/procedural -> instancing khi nguồn
  // là một Mesh đơn (plan thuần ở lõi twin, mirror tại renderer).
  const firstInstanceId = sceneDef.models[0]?.id ?? 'main';
  const groups = new Map<string, TwinResolvedNodeDto[]>();
  for (const node of dto.nodes) {
    const key =
      node.modelNode === undefined
        ? 'procedural-box'
        : `${node.modelInstance ?? firstInstanceId}\u0000${node.modelNode}`;
    const list = groups.get(key);
    if (list === undefined) groups.set(key, [node]);
    else list.push(node);
  }

  const targets = new Map<string, TintTarget>();
  const pickObjects: THREE.Object3D[] = [];
  const pickNodeByObject = new Map<THREE.Object3D, string>();
  const registerPick = (object: THREE.Object3D, nodeId: string): void => {
    object.traverse((child) => {
      if (isMesh(child)) {
        pickObjects.push(child);
        if (!pickNodeByObject.has(child)) pickNodeByObject.set(child, nodeId);
      }
    });
  };

  for (const [key, nodes] of groups) {
    const [instanceId, modelNodeName] =
      key === 'procedural-box' ? [firstInstanceId, undefined] : key.split('\u0000');
    const source =
      modelNodeName === undefined
        ? undefined
        : byInstanceName.get(instanceId)?.get(modelNodeName);
    const sourceSkinned =
      source !== undefined &&
      (source as { isSkinnedMesh?: boolean }).isSkinnedMesh === true;
    if (nodes.length >= 2 && (source === undefined || (isMesh(source) && !sourceSkinned))) {
      // InstancedMesh: một draw call cho cả nhóm lặp, màu theo instance.
      const geometry =
        source !== undefined && isMesh(source)
          ? source.geometry
          : new THREE.BoxGeometry(1, 1, 1);
      const material = new THREE.MeshStandardMaterial({ color: 0xffffff });
      const instanced = new THREE.InstancedMesh(geometry, material, nodes.length);
      instanced.castShadow = true;
      instanced.receiveShadow = true;
      const matrix = new THREE.Matrix4();
      // Cùng ngữ nghĩa clone đơn: transform node twin là LOCAL dưới
      // cha của node GLB nguồn (thừa hưởng instance group), vắng
      // thành phần nào giữ local nguồn (vd scale mm 0.001). Compose
      // local với world của cha nguồn — không dùng position node
      // thẳng làm world (lệch khi instance có transform, gate
      // P6.6.2 INFO). Procedural không cha instance: scene-level
      // như clone hộp đơn.
      let sourceLocal: TwinTrs | undefined;
      let parentWorld: TwinTrs | undefined;
      if (source !== undefined) {
        source.updateWorldMatrix(true, false);
        sourceLocal = {
          position: [source.position.x, source.position.y, source.position.z],
          quaternion: [
            source.quaternion.x,
            source.quaternion.y,
            source.quaternion.z,
            source.quaternion.w,
          ],
          scale: [source.scale.x, source.scale.y, source.scale.z],
        };
        const parentPos = new THREE.Vector3();
        const parentQuat = new THREE.Quaternion();
        const parentScale = new THREE.Vector3(1, 1, 1);
        source.parent?.matrixWorld.decompose(parentPos, parentQuat, parentScale);
        parentWorld = {
          position: [parentPos.x, parentPos.y, parentPos.z],
          quaternion: [parentQuat.x, parentQuat.y, parentQuat.z, parentQuat.w],
          scale: [parentScale.x, parentScale.y, parentScale.z],
        };
      }
      nodes.forEach((node, index) => {
        const world: TwinTrs =
          sourceLocal !== undefined && parentWorld !== undefined
            ? twinComposeTransform(
                parentWorld,
                twinCloneLocalTransform(node.transform, sourceLocal, index),
              )
            : {
                position: node.transform?.position ?? [
                  index * 2.5 - (nodes.length - 1) * 1.25,
                  0.5,
                  0,
                ],
                quaternion:
                  node.transform?.rotationDeg !== undefined
                    ? twinQuaternionFromEulerDeg(node.transform.rotationDeg)
                    : [0, 0, 0, 1],
                scale: node.transform?.scale ?? [1, 1, 1],
              };
        const base = new THREE.Vector3(
          world.position[0],
          world.position[1],
          world.position[2],
        );
        const quaternion = new THREE.Quaternion(
          world.quaternion[0],
          world.quaternion[1],
          world.quaternion[2],
          world.quaternion[3],
        );
        const baseScale = new THREE.Vector3(
          world.scale[0],
          world.scale[1],
          world.scale[2],
        );
        matrix.compose(base, quaternion, baseScale);
        instanced.setMatrixAt(index, matrix);
        instanced.setColorAt(index, new THREE.Color(node.colors.unknown));
        targets.set(node.id, {
          nodeId: node.id,
          materials: [material],
          instanced: {
            mesh: instanced,
            index,
            basePosition: base.clone(),
            baseQuaternion: quaternion.clone(),
            baseScale: baseScale.clone(),
          },
          object: instanced,
          baseRotation: new THREE.Euler(),
          baseScale: new THREE.Vector3(1, 1, 1),
          basePosition: base.clone(),
          instanceId,
        });
      });
      instanced.instanceMatrix.needsUpdate = true;
      if (instanced.instanceColor !== null) instanced.instanceColor.needsUpdate = true;
      if (source !== undefined) source.visible = false;
      scene.add(instanced);
      pickObjects.push(instanced);
      continue;
    }
    nodes.forEach((node, index) => {
      if (source === undefined) {
        // Node procedural: hộp tại transform/lưới mặc định.
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(1, 1, 1),
          new THREE.MeshStandardMaterial({ color: node.colors.unknown }),
        );
        mesh.position.set(index * 2.5 - (nodes.length - 1) * 1.25, 0.5, 0);
        applyTransform(mesh, node, 0);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        scene.add(mesh);
        targets.set(node.id, {
          nodeId: node.id,
          materials: [mesh.material],
          object: mesh,
          baseRotation: mesh.rotation.clone(),
          baseScale: mesh.scale.clone(),
          basePosition: mesh.position.clone(),
          instanceId: node.modelInstance ?? firstInstanceId,
        });
        registerPick(mesh, node.id);
        return;
      }
      const object = index === 0 ? source : source.clone(true);
      if (index > 0) {
        applyTransform(object, node, index);
        // Clone nằm cùng cha với nguồn để thừa hưởng transform
        // instance (group) như bản gốc.
        (source.parent ?? scene).add(object);
      } else if (node.transform !== undefined) {
        applyTransform(object, node, 0);
      }
      const materials = cloneMaterials(object);
      targets.set(node.id, {
        nodeId: node.id,
        materials,
        object,
        baseRotation: object.rotation.clone(),
        baseScale: object.scale.clone(),
        basePosition: object.position.clone(),
        instanceId: node.modelInstance ?? instanceId,
      });
      registerPick(object, node.id);
    });
  }

  // Vòng chọn: hộp bao quanh object được chọn (không đổi màu trạng thái).
  const selection = new THREE.BoxHelper(new THREE.Object3D(), 0xff8c00);
  selection.visible = false;
  scene.add(selection);

  // Trạng thái xem P6.6.3: isolate/ẩn tay + visibility behavior +
  // chế độ đo. Node ẩn không pick/hover được (raycaster không tự bỏ
  // object visible=false nên lọc tường minh theo effectiveVisible).
  let viewFilter: TwinViewFilter = {
    isolatedNodeIds: null,
    hiddenNodeIds: new Set<string>(),
    isolatedInstanceId: null,
  };
  let behaviorTransforms: ReadonlyMap<string, TwinBehaviorNodeTransform> =
    new Map();
  let measureMode = false;
  const effectiveVisible = (target: TintTarget): boolean => {
    if (behaviorTransforms.get(target.nodeId)?.visible === false) return false;
    if (viewFilter.hiddenNodeIds.has(target.nodeId)) return false;
    const isolated = viewFilter.isolatedNodeIds;
    if (isolated !== null && isolated.size > 0 && !isolated.has(target.nodeId)) {
      return false;
    }
    if (
      viewFilter.isolatedInstanceId !== null &&
      target.instanceId !== viewFilter.isolatedInstanceId
    ) {
      return false;
    }
    return true;
  };
  // Đường đo + marker 2 điểm (ẩn tới khi có đủ điểm).
  const measureGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(),
    new THREE.Vector3(),
  ]);
  const measureLine = new THREE.Line(
    measureGeometry,
    new THREE.LineBasicMaterial({ color: 0xff8c00 }),
  );
  measureLine.visible = false;
  scene.add(measureLine);
  const measureMarkers = [0, 1].map(() => {
    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0xff8c00 }),
    );
    marker.visible = false;
    scene.add(marker);
    return marker;
  });

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let hovered: string | null = null;
  const nodeIdOfHit = (hit: THREE.Intersection): string | null => {
    if (hit.object instanceof THREE.InstancedMesh && hit.instanceId !== undefined) {
      for (const target of targets.values()) {
        if (target.instanced?.mesh === hit.object && target.instanced.index === hit.instanceId) {
          return target.nodeId;
        }
      }
      return null;
    }
    return pickNodeByObject.get(hit.object) ?? null;
  };
  const pickHitAt = (
    event: PointerEvent,
  ): { nodeId: string | null; point: TwinVec3 } | null => {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(pickObjects, false);
    for (const hit of hits) {
      const nodeId = nodeIdOfHit(hit);
      if (nodeId !== null) {
        const target = targets.get(nodeId);
        if (target === undefined || !effectiveVisible(target)) continue;
      }
      return {
        nodeId,
        point: [hit.point.x, hit.point.y, hit.point.z],
      };
    }
    return null;
  };
  const pickAt = (event: PointerEvent): string | null =>
    pickHitAt(event)?.nodeId ?? null;
  // Raycast geometry lớn (tới 1M tam giác) mỗi pointermove là đóng
  // băng UI: throttle 50 ms + trailing event cuối thắng.
  let lastPickAt = 0;
  let pendingHover: PointerEvent | null = null;
  let hoverTimer: ReturnType<typeof setTimeout> | undefined;
  const applyHover = (event: PointerEvent): void => {
    lastPickAt = performance.now();
    const nodeId = pickAt(event);
    if (nodeId !== hovered) {
      hovered = nodeId;
      renderer.domElement.style.cursor = nodeId === null ? '' : 'pointer';
    }
    callbacks.onHover(nodeId, event.clientX, event.clientY);
  };
  const onPointerMove = (event: PointerEvent): void => {
    const wait = 50 - (performance.now() - lastPickAt);
    if (wait <= 0) {
      applyHover(event);
      return;
    }
    pendingHover = event;
    if (hoverTimer === undefined) {
      hoverTimer = setTimeout(() => {
        hoverTimer = undefined;
        if (pendingHover !== null) {
          const pending = pendingHover;
          pendingHover = null;
          applyHover(pending);
        }
      }, wait);
    }
  };
  const onClick = (event: PointerEvent): void => {
    if (measureMode && callbacks.onMeasurePoint !== undefined) {
      const hit = pickHitAt(event);
      if (hit !== null) callbacks.onMeasurePoint(hit.point, hit.nodeId);
      return;
    }
    const nodeId = pickAt(event);
    if (nodeId !== null) callbacks.onPick(nodeId);
  };
  const onContextLost = (event: Event): void => {
    event.preventDefault();
    callbacks.onContextLost();
  };
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('click', onClick);
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);

  const resize = (): void => {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(container);

  let quality: TwinQuality = 'high';
  let frames = 0;
  let fpsWindowStart = performance.now();
  const fpsSamples: number[] = [];
  let raf = 0;
  let disposed = false;
  const applyQuality = (next: TwinQuality): void => {
    quality = next;
    const cap = next === 'high' ? 2 : next === 'medium' ? 1.25 : 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, cap));
    directional.castShadow = next === 'high';
    resize();
  };
  const loop = (): void => {
    if (disposed) return;
    raf = requestAnimationFrame(loop);
    controls.update();
    renderer.render(scene, camera);
    frames += 1;
    const now = performance.now();
    if (now - fpsWindowStart >= 1000) {
      const fps = Math.round((frames * 1000) / (now - fpsWindowStart));
      frames = 0;
      fpsWindowStart = now;
      fpsSamples.push(fps);
      if (fpsSamples.length > 3) fpsSamples.shift();
      const next = nextTwinQuality(quality, fpsSamples);
      if (next !== quality) applyQuality(next);
      callbacks.onStats(fps, quality, renderer.info.render.calls);
    }
  };
  loop();

  // Màu trạng thái + behavior blink/transform áp chung một đường:
  // blinkColor (pha bật) thắng màu trạng thái, pha tắt trả màu gốc.
  let stateColors: ReadonlyMap<string, string> = new Map();
  let selectedNodeId: string | null = null;
  const paint = (): void => {
    for (const target of targets.values()) {
      const behavior = behaviorTransforms.get(target.nodeId);
      const color = behavior?.blinkColor ?? stateColors.get(target.nodeId);
      if (color === undefined) continue;
      if (target.instanced !== undefined) {
        target.instanced.mesh.setColorAt(
          target.instanced.index,
          new THREE.Color(color),
        );
        if (target.instanced.mesh.instanceColor !== null) {
          target.instanced.mesh.instanceColor.needsUpdate = true;
        }
      } else {
        for (const material of target.materials) {
          material.color.set(color);
          material.emissive.set(color);
          material.emissiveIntensity = 0.18;
        }
      }
    }
  };
  // Sprite nhãn label/hotspot: canvas fillText text thuần (không
  // HTML/innerHTML), hotspot thắng label khi cả hai cùng node. Text
  // đổi mới vẽ lại texture; node ẩn/isolate thì sprite ẩn theo.
  interface LabelSprite {
    sprite: THREE.Sprite;
    texture: THREE.CanvasTexture;
    text: string;
    color: string;
  }
  const labelSprites = new Map<string, LabelSprite>();
  const drawLabelSprite = (text: string, color: string): THREE.CanvasTexture => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx !== null) {
      ctx.fillStyle = TWIN_LABEL_SPRITE.bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = color;
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);
      ctx.fillStyle = TWIN_LABEL_SPRITE.fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      let fontSize = 46;
      ctx.font = `600 ${String(fontSize)}px sans-serif`;
      while (ctx.measureText(text).width > canvas.width - 32 && fontSize > 18) {
        fontSize -= 4;
        ctx.font = `600 ${String(fontSize)}px sans-serif`;
      }
      ctx.fillText(text, canvas.width / 2, canvas.height / 2, canvas.width - 32);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  };
  const removeLabelSprite = (nodeId: string): void => {
    const existing = labelSprites.get(nodeId);
    if (existing === undefined) return;
    scene.remove(existing.sprite);
    existing.texture.dispose();
    existing.sprite.material.dispose();
    labelSprites.delete(nodeId);
  };
  const syncLabelSprite = (
    target: TintTarget,
    behavior: TwinBehaviorNodeTransform | undefined,
    visible: boolean,
  ): void => {
    const text = behavior?.hotspotText ?? behavior?.labelText;
    if (text === undefined || text === '' || !visible) {
      const existing = labelSprites.get(target.nodeId);
      if (existing !== undefined) existing.sprite.visible = false;
      if (text === undefined) removeLabelSprite(target.nodeId);
      return;
    }
    const color = behavior?.hotspotColor ?? TWIN_LABEL_SPRITE.border;
    let entry = labelSprites.get(target.nodeId);
    if (entry === undefined || entry.text !== text || entry.color !== color) {
      removeLabelSprite(target.nodeId);
      const texture = drawLabelSprite(text, color);
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true }),
      );
      sprite.scale.set(1.8, 0.45, 1);
      sprite.renderOrder = 10;
      scene.add(sprite);
      entry = { sprite, texture, text, color };
      labelSprites.set(target.nodeId, entry);
    }
    const world = new THREE.Vector3();
    if (target.instanced !== undefined) {
      world.copy(target.instanced.basePosition);
      const offset = behavior?.positionOffsetM;
      world.x += offset?.x ?? 0;
      world.y += offset?.y ?? 0;
      world.z += offset?.z ?? 0;
    } else {
      target.object.getWorldPosition(world);
    }
    entry.sprite.position.set(world.x, world.y + 1.15, world.z);
    entry.sprite.visible = true;
  };

  const applyBehaviors = (): void => {
    const matrix = new THREE.Matrix4();
    const behaviorQuat = new THREE.Quaternion();
    const behaviorEuler = new THREE.Euler();
    for (const target of targets.values()) {
      const behavior = behaviorTransforms.get(target.nodeId);
      const rotation = behavior?.rotationDeg;
      const offset = behavior?.positionOffsetM;
      const scaleY = behavior?.scaleY ?? 1;
      const visible = effectiveVisible(target);
      if (target.instanced !== undefined) {
        behaviorEuler.set(
          THREE.MathUtils.degToRad(rotation?.x ?? 0),
          THREE.MathUtils.degToRad(rotation?.y ?? 0),
          THREE.MathUtils.degToRad(rotation?.z ?? 0),
        );
        behaviorQuat.setFromEuler(behaviorEuler);
        const position = target.instanced.basePosition.clone();
        position.x += offset?.x ?? 0;
        position.y += offset?.y ?? 0;
        position.z += offset?.z ?? 0;
        matrix.compose(
          position,
          target.instanced.baseQuaternion.clone().multiply(behaviorQuat),
          visible
            ? new THREE.Vector3(
                target.instanced.baseScale.x,
                target.instanced.baseScale.y * scaleY,
                target.instanced.baseScale.z,
              )
            : new THREE.Vector3(0, 0, 0),
        );
        target.instanced.mesh.setMatrixAt(target.instanced.index, matrix);
        target.instanced.mesh.instanceMatrix.needsUpdate = true;
      } else {
        target.object.visible = visible;
        target.object.position.set(
          target.basePosition.x + (offset?.x ?? 0),
          target.basePosition.y + (offset?.y ?? 0),
          target.basePosition.z + (offset?.z ?? 0),
        );
        target.object.rotation.set(
          target.baseRotation.x + THREE.MathUtils.degToRad(rotation?.x ?? 0),
          target.baseRotation.y + THREE.MathUtils.degToRad(rotation?.y ?? 0),
          target.baseRotation.z + THREE.MathUtils.degToRad(rotation?.z ?? 0),
        );
        target.object.scale.set(
          target.baseScale.x,
          target.baseScale.y * scaleY,
          target.baseScale.z,
        );
      }
      syncLabelSprite(target, behavior, visible);
    }
    paint();
    if (selectedNodeId !== null) {
      const target = targets.get(selectedNodeId);
      if (
        target !== undefined &&
        target.instanced === undefined &&
        effectiveVisible(target)
      ) {
        selection.setFromObject(target.object);
        selection.visible = true;
      } else if (target !== undefined && !effectiveVisible(target)) {
        selection.visible = false;
      }
    }
  };

  return {
    setNodeColors(colors) {
      stateColors = colors;
      paint();
    },
    setBehaviorTransforms(transforms) {
      behaviorTransforms = transforms;
      applyBehaviors();
    },
    setSelected(nodeId) {
      selectedNodeId = nodeId;
      if (nodeId === null) {
        selection.visible = false;
        return;
      }
      const target = targets.get(nodeId);
      if (target === undefined || !effectiveVisible(target)) {
        selection.visible = false;
        return;
      }
      selection.setFromObject(target.object);
      selection.visible = true;
    },
    setViewFilter(filter) {
      viewFilter = filter;
      applyBehaviors();
    },
    setMeasureMode(enabled) {
      measureMode = enabled;
      renderer.domElement.style.cursor = enabled ? 'crosshair' : '';
    },
    setMeasurePoints(a, b) {
      const points = [a, b];
      points.forEach((point, i) => {
        const marker = measureMarkers[i] as THREE.Mesh;
        if (point === null) {
          marker.visible = false;
        } else {
          marker.position.set(point[0], point[1], point[2]);
          marker.visible = true;
        }
      });
      if (a !== null && b !== null) {
        measureGeometry.setFromPoints([
          new THREE.Vector3(a[0], a[1], a[2]),
          new THREE.Vector3(b[0], b[1], b[2]),
        ]);
        measureLine.visible = true;
      } else {
        measureLine.visible = false;
      }
    },
    getCamera() {
      return {
        position: [camera.position.x, camera.position.y, camera.position.z],
        target: [controls.target.x, controls.target.y, controls.target.z],
        fov: camera.fov,
      };
    },
    setCamera(next) {
      camera.position.set(next.position[0], next.position[1], next.position[2]);
      controls.target.set(next.target[0], next.target[1], next.target[2]);
      camera.fov = next.fov;
      camera.updateProjectionMatrix();
      controls.update();
    },
    getNodeWorldPosition(nodeId) {
      const target = targets.get(nodeId);
      if (target === undefined) return null;
      if (target.instanced !== undefined) {
        const offset = behaviorTransforms.get(nodeId)?.positionOffsetM;
        const base = target.instanced.basePosition;
        return [
          base.x + (offset?.x ?? 0),
          base.y + (offset?.y ?? 0),
          base.z + (offset?.z ?? 0),
        ];
      }
      const world = new THREE.Vector3();
      target.object.getWorldPosition(world);
      return [world.x, world.y, world.z];
    },
    dispose() {
      disposed = true;
      if (hoverTimer !== undefined) clearTimeout(hoverTimer);
      pendingHover = null;
      cancelAnimationFrame(raf);
      observer.disconnect();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('click', onClick);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      scene.traverse((object) => {
        if (isMesh(object)) {
          object.geometry.dispose();
          const list = Array.isArray(object.material)
            ? object.material
            : [object.material];
          for (const material of list) {
            // Mọi texture gắn material (map/normal/ao/alpha/bump/
            // displacement/light/env...), không chỉ 5 slot thường gặp.
            for (const value of Object.values(material)) {
              if ((value as THREE.Texture | null)?.isTexture === true) {
                (value as THREE.Texture).dispose();
              }
            }
            material.dispose();
          }
        }
      });
      for (const nodeId of [...labelSprites.keys()]) removeLabelSprite(nodeId);
      measureGeometry.dispose();
      (measureLine.material as THREE.Material).dispose();
      for (const marker of measureMarkers) {
        marker.geometry.dispose();
        (marker.material as THREE.Material).dispose();
      }
      selection.geometry.dispose();
      (selection.material as THREE.Material).dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
