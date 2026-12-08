/* eslint-disable max-lines */
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import AvatarCall from "../../avatar-call";
import { isAbortError, createLoadLogger, type SkyTraveler, type AmbientAnimation, BLOCKED_ZOOM_DURATION_MS, BLOCKED_ZOOM_SCALE, BLOCKED_ZOOM_GESTURE_SETTLE_MS, NAVIGATION_ARROW_Y, WASHINGTON_ARROW_POSITION, UNION_ARROW_POSITION, MANHATTAN_CENTER, WASHINGTON_CENTER, UNION_CENTER, WASHINGTON_PARK_VISUAL_CENTER, UNION_PARK_VISUAL_CENTER, MANHATTAN_CAMERA_HEIGHT, MANHATTAN_CAMERA_RADIUS, WORLD_UP, type MapView, type CityOverview } from "../shared/core";
import { GLOBE_RADIUS, GLOBE_START_CAMERA_DISTANCE, GLOBE_MAX_CAMERA_DISTANCE, createWatercolorGlobe, createStarField, northUpGlobeQuaternion, IMPORTED_EARTH_SD_LATITUDE, IMPORTED_EARTH_SD_LONGITUDE } from "../globe/scene";
import { createManhattanDestinationMarker, ClickableLandmark, createBuildingGlow, createWorldNavigationArrow } from "../manhattan/navigation";
import { loadGlb } from "../shared/gltf-loader";
import { createNeighborhoodBirdTravelers, createGlobeClouds } from "../manhattan/ambient/sky";
import { createMapRenderer, renderMapFrame, readMapDeviceCapabilities } from "../shared/rendering";
import { animateGlobeClouds } from "../animation/globe-clouds";
import { animateGlobeTravelers, createGlobeTravelers } from "../animation/globe-travelers";
import { animateLandmarks } from "../animation/landmarks";
import { animateTravelers } from "../animation/travelers";
import { animateArrivals, type SpringArrival } from "../animation/arrivals";
import {
  animateDestinationMarkers,
  animateNavigationArrow,
  animateNeighborhoodMarkers,
} from "../animation/markers";
import { createAdaptiveResolution } from "../animation/adaptive-resolution";
import { getMapQualityProfile } from "../shared/quality-profile";
import { startManhattanLoading } from "../manhattan/loading/manhattan-loader";
import { disposeScenes, disposeSceneObjects } from "./dispose-runtime";
import { createHitTesting } from "../interaction/hit-testing";
import { createInputController } from "../interaction/input-controller";
import { createViewportLifecycle } from "./viewport-lifecycle";
import { getLandmarkFitZoom } from "./landmark-framing";
import { constrainCameraToCoverage, getCoverageDepthRange } from "./coverage-framing";
import { getNextNavigationView } from "./navigation-route";
import { createSanDiegoDistrictMarker, constrainSanDiegoMarkers } from "../san-diego/district-markers";
import type { SanDiegoCamera, SanDiegoDistrict, SanDiegoAnnotation, SanDiegoScene, SanDiegoDetail } from "../san-diego/load-scene";
import { adjustFreeCamera, serializeFreeCamera, SAN_DIEGO_FREE_CAMERA_ENABLED, type FreeCameraGesture } from "./san-diego-free-camera";
import { AGENT_COMMAND_EVENT, createMapViewSettledReporter, type AgentCommand } from "@/agent/contracts/types";
import { getCameraView, getCityOverview, getParentMapView, isSanDiegoView, getLandmarkCameraViewForRoot, type CameraViewId, type SanDiegoDistrictView } from "@/agent/context/camera-views";
import { createMapAudioController } from "../../site-audio";
import { createSanDiegoLandmarkGlow } from "../san-diego/scene-resources";
import { createTorreyPinesWaves } from "../san-diego/ocean-waves";
import { createSanDiegoSky } from "../san-diego/sky";

export default function GlobalMap({ experienceStarted, onReady }: { experienceStarted: boolean; onReady?: () => void }) {
  const mountRef = useRef<HTMLDivElement>(null);
  const switchStudyRef = useRef<(next: MapView, updateUrl?: boolean) => void>(() => undefined);
  const experienceStartedRef = useRef(experienceStarted);
  const onReadyRef = useRef(onReady);
  const [status, setStatus] = useState("");
  const [closeupLoadError, setCloseupLoadError] = useState("");
  const [currentView, setCurrentView] = useState<CameraViewId>("globe");
  const freeCameraActionsRef = useRef<{ reset: () => void; snapshot: () => string | null } | null>(null);
  const [cameraCopyStatus, setCameraCopyStatus] = useState("");
  const [cameraCopyFallback, setCameraCopyFallback] = useState("");
  const showFreeCamera = SAN_DIEGO_FREE_CAMERA_ENABLED
    && isSanDiegoView(currentView);
  const copyCameraView = async () => {
    const snapshot = freeCameraActionsRef.current?.snapshot();
    if (!snapshot) return;
    try {
      await navigator.clipboard.writeText(snapshot);
      setCameraCopyStatus("View copied.");
      setCameraCopyFallback("");
    } catch {
      setCameraCopyStatus("Clipboard unavailable. Select and copy this view:");
      setCameraCopyFallback(snapshot);
    }
  };

  useEffect(() => {
    experienceStartedRef.current = experienceStarted;
    onReadyRef.current = onReady;
  }, [experienceStarted, onReady]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let activeStudy: MapView = "globe";
    const mapAudio = createMapAudioController();
    const isUnion = false;
    const studyName = isUnion ? "Union Square" : "Washington Square";
    const loadLogPrefix = `[${studyName.replaceAll(" ", "")} load]`;
    const logLoad = createLoadLogger(loadLogPrefix);
    const parkCenter = MANHATTAN_CENTER.clone().setY(0);
    let disposed = false;
    let globeModelReady = false;
    let worldReadyReported = false;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const abortController = new AbortController();
    const visibilityWaiters = new Set<() => void>();
    const waitForVisible = () => {
      if (document.visibilityState === "visible") return Promise.resolve();
      return new Promise<void>((resolve) => visibilityWaiters.add(resolve));
    };
    const yieldToMainThread = () => new Promise<void>((resolve) => window.setTimeout(resolve, 0));

    const scene = new THREE.Scene();
    const sanDiegoScene = new THREE.Scene();
    const sanDiegoSkyScene = new THREE.Scene();
    sanDiegoSkyScene.add(new THREE.HemisphereLight(0xffffff, 0xded8cc, 2.4));
    const sanDiegoSkyLight = new THREE.DirectionalLight(0xffffff, 1.8);
    sanDiegoSkyLight.position.set(-600, 1200, 500);
    sanDiegoSkyScene.add(sanDiegoSkyLight);
    let sanDiegoSky: ReturnType<typeof createSanDiegoSky> | null = null;
    let sanDiegoWaves: ReturnType<typeof createTorreyPinesWaves> | null = null;
    sanDiegoScene.name = "San Diego — coast and canyon districts";
    sanDiegoScene.background = new THREE.Color(0x9fb77f);
    sanDiegoScene.add(new THREE.HemisphereLight(0xfffcf2, 0x839975, 1.9));
    const sanDiegoSun = new THREE.DirectionalLight(0xfff0d9, 1.4);
    sanDiegoSun.position.set(-900, 1800, 800);
    sanDiegoSun.castShadow = true;
    sanDiegoSun.shadow.mapSize.set(2048, 2048);
    Object.assign(sanDiegoSun.shadow.camera, { left: -1600, right: 1600, top: 1600, bottom: -1600, far: 5000 });
    sanDiegoSun.shadow.camera.updateProjectionMatrix();
    sanDiegoSun.shadow.bias = -0.00015;
    sanDiegoSun.shadow.radius = 6;
    // Hidden New York tile loads also dirty the shared renderer shadow map.
    // San Diego's fixed light only needs a redraw when its own casters move.
    sanDiegoSun.shadow.autoUpdate = false;
    sanDiegoSun.shadow.needsUpdate = true;
    sanDiegoScene.add(sanDiegoSun, sanDiegoSun.target);
    let sanDiegoOverview: SanDiegoCamera = { target: [0, 0, 0], height: 12000, radius: 14000, zoom: 0.03 };
    let sanDiegoCoverage: THREE.Box3 | null = null;
    let sanDiegoTransitionCoverage: THREE.Box3 | null = null;
    const sanDiegoDistricts = new Map<SanDiegoDistrictView, SanDiegoDistrict>();
    const sanDiegoDistrictMarkers = new Map<THREE.Object3D, SanDiegoDistrictView>();
    const sanDiegoDistrictBounds = new Map<SanDiegoDistrictView, THREE.Box3>();
    const sanDiegoAnnotations: SanDiegoAnnotation[] = [];
    let sanDiegoReady = false;
    let sanDiegoModel: SanDiegoScene | null = null;
    let sanDiegoRegionalGroup: THREE.Group | null = null;
    const sanDiegoAbortController = new AbortController();
    let sanDiegoLoading: Promise<boolean> | null = null;
    let ensureSanDiego: (view?: CameraViewId, isCurrent?: () => boolean) => Promise<boolean> = () => Promise.resolve(false);
    let navigationGeneration = 0;
    let applyQualityProfile = () => undefined;
    const globeScene = new THREE.Scene();
    const skyOverlayScene = new THREE.Scene();
    skyOverlayScene.add(new THREE.HemisphereLight(0xffffff, 0xded8cc, 2.4));
    const skyOverlayKey = new THREE.DirectionalLight(0xffffff, 1.8);
    skyOverlayKey.position.set(-600, 1200, 500);
    skyOverlayScene.add(skyOverlayKey);
    // Water is the persistent frame-zero backdrop. The land datum springs over
    // it, so river areas never change color when the WebGL canvas takes over.
    scene.background = new THREE.Color(0x354345);
    scene.fog = null;

    globeScene.background = new THREE.Color(0x000000);
    globeScene.add(createStarField());
    globeScene.add(new THREE.HemisphereLight(0xfff4dc, 0x71838a, 2.45));
    const globeKey = new THREE.DirectionalLight(0xffd7a3, 2.15);
    globeKey.position.set(-520, 760, 820);
    globeScene.add(globeKey);
    const {
      group: globe,
      marker: manhattanGlobeMarker,
      leader: manhattanGlobeLeader,
      sanDiegoMarker: sanDiegoGlobeMarker,
      sanDiegoLeader: sanDiegoGlobeLeader,
      placeholder: globePlaceholder,
    } = createWatercolorGlobe();
    const globeClouds = createGlobeClouds();
    const globeTravelers = createGlobeTravelers();
    const globeCloudLocalDown = new THREE.Vector3(0, -1, 0);
    const globeCloudInward = new THREE.Vector3();
    globe.add(globeClouds);
    globe.add(globeTravelers);
    globeScene.add(globe);
    void loadGlb("/models/low-poly-planet-earth-e54e8607.glb", abortController.signal)
      .then((gltf) => {
        if (disposed) { disposeSceneObjects([gltf.scene]); return; }
        const bounds = new THREE.Box3().setFromObject(gltf.scene);
        const size = bounds.getSize(new THREE.Vector3());
        const center = bounds.getCenter(new THREE.Vector3());
        const scale = (GLOBE_RADIUS * 2) / Math.max(size.x, size.y, size.z);
        gltf.scene.scale.setScalar(scale);
        gltf.scene.position.copy(center).multiplyScalar(-scale);
        gltf.scene.name = "Lowpoly Earth by morejpeg — recolored ocean and land";
        gltf.scene.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return;
          object.castShadow = false;
          object.receiveShadow = false;
          if (object.name.toLowerCase().includes("water")) {
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            for (const material of materials) {
              if (!(material instanceof THREE.MeshStandardMaterial)) continue;
              material.color.set(0x7894a0);
              material.roughness = 0.9;
              material.metalness = 0;
            }
          }
        });
        globe.add(gltf.scene);
        globe.remove(globePlaceholder);
        globePlaceholder.geometry.dispose();
        (globePlaceholder.material as THREE.Material).dispose();
        globeModelReady = true;
      })
      .catch((error) => {
        if (!isAbortError(error)) console.warn("[Globe] Imported Earth failed; using placeholder", error);
        if (!disposed) globeModelReady = true;
      });
    const globeMarkers = new Map<CityOverview, THREE.Object3D>([
      ["manhattan", manhattanGlobeMarker], ["san-diego", sanDiegoGlobeMarker],
    ]);
    const globeMarkerStates = [
      { destination: "manhattan" as const, marker: manhattanGlobeMarker, leader: manhattanGlobeLeader },
      { destination: "san-diego" as const, marker: sanDiegoGlobeMarker, leader: sanDiegoGlobeLeader },
    ].map((entry) => {
      const markerMaterials: Array<THREE.MeshBasicMaterial | THREE.SpriteMaterial> = [];
      const leaderMaterials: THREE.LineBasicMaterial[] = [];
      entry.marker.traverse((object) => {
        if (!(object instanceof THREE.Mesh || object instanceof THREE.Sprite || object instanceof THREE.Line)) return;
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          if (material instanceof THREE.LineBasicMaterial) leaderMaterials.push(material);
          else if (material instanceof THREE.MeshBasicMaterial || material instanceof THREE.SpriteMaterial) markerMaterials.push(material);
        }
      });
      return { ...entry, markerMaterials, leaderMaterials, facing: 0 };
    });
    const markerWorldPosition = new THREE.Vector3();
    const globeCameraDirection = new THREE.Vector3();
    const globeHomeQuaternion = globe.quaternion.clone();
    const globeTransitionStartQuaternion = globe.quaternion.clone();
    const globeTransitionTargetQuaternion = globe.quaternion.clone();
    const cityGlobeQuaternions = {
      manhattan: globeHomeQuaternion.clone(),
      "san-diego": northUpGlobeQuaternion(IMPORTED_EARTH_SD_LATITUDE, IMPORTED_EARTH_SD_LONGITUDE),
    };
    const globeYawQuaternion = new THREE.Quaternion();
    const globePitchQuaternion = new THREE.Quaternion();
    const globeScreenRight = new THREE.Vector3(1, 0, 0);
    let globeOrbitYaw = 0;
    let globeOrbitPitch = 0;
    const updateGlobeOrbit = () => {
      globeYawQuaternion.setFromAxisAngle(WORLD_UP, globeOrbitYaw);
      globePitchQuaternion.setFromAxisAngle(globeScreenRight, globeOrbitPitch);
      globe.quaternion.copy(globePitchQuaternion).multiply(globeYawQuaternion).multiply(globeHomeQuaternion);
    };
    const globeCamera = new THREE.PerspectiveCamera(34, 1, 10, 4000);
    const globeCameraStart = new THREE.Vector3(0, 0, GLOBE_START_CAMERA_DISTANCE);
    const globeCameraEnd = new THREE.Vector3(0, 0, GLOBE_RADIUS + 42);
    globeCamera.position.copy(globeCameraStart);
    globeCamera.lookAt(0, 0, 0);
    let globeCameraDistance = globeCameraStart.length();
    let globeBlockedZoomStartedAt = 0;
    let globeBlockedZoomOriginDistance = globeCameraDistance;
    const setGlobeCameraDistance = (distance: number) => {
      globeCameraDistance = THREE.MathUtils.clamp(distance, 850, GLOBE_MAX_CAMERA_DISTANCE);
      globeCamera.position.copy(globeCameraStart).normalize().multiplyScalar(globeCameraDistance);
      globeCamera.lookAt(0, 0, 0);
    };
    const blockGlobeZoom = () => {
      if (globeBlockedZoomStartedAt) return;
      globeBlockedZoomOriginDistance = globeCameraDistance;
      globeBlockedZoomStartedAt = performance.now();
      inputController?.keepFullFrameRateUntil(performance.now() + BLOCKED_ZOOM_DURATION_MS);
    };
    const zoomGlobeOut = (requestedDistance: number) => {
      if (requestedDistance > GLOBE_MAX_CAMERA_DISTANCE) {
        blockGlobeZoom();
        return;
      }
      setGlobeCameraDistance(requestedDistance);
    };
    const cloudVeil = document.createElement("div");
    cloudVeil.className = "globe-cloud-transition";
    let globeTransitionStartedAt = 0;
    let globeTransitionLanded = false;
    let globeTransitionDirection: "in" | "out" | null = null;
    let globeTransitionCity: CityOverview = "manhattan";
    let cityEntryGeneration = 0;
    let cityEntryReady = false;
    let reverseTransitionStartZoom = 0.3;
    const GLOBE_TRANSITION_DURATION_MS = 2168;

    const camera = new THREE.OrthographicCamera(-500, 500, 390, -390, 10, 3500);
    const sanDiegoSkyCamera = camera.clone();
    const overviewCameraTarget = MANHATTAN_CENTER.clone();
    const cameraTarget = overviewCameraTarget.clone();
    const desiredCameraTarget = cameraTarget.clone();
    let cameraHeight = MANHATTAN_CAMERA_HEIGHT;
    let cameraRadius = MANHATTAN_CAMERA_RADIUS;
    let cameraAzimuth = 0;
    let desiredCameraHeight = cameraHeight;
    let desiredCameraRadius = cameraRadius;
    let desiredCameraAzimuth = cameraAzimuth;
    let desiredCameraZoom = 0.3;
    camera.zoom = desiredCameraZoom;
    let cameraLocked = false, cameraTransitioning = false; const reportSettledView = createMapViewSettledReporter();
    let pendingAgentDestination: CameraViewId | null = null;
    const isCityRequestCurrent = (city: CityOverview) => {
      // A cancelled or superseded first load may still finish into its cache.
      // Only the destination the user is currently visiting owns status text.
      if (activeStudy !== "globe") return (isSanDiegoView(activeStudy) ? "san-diego" : "manhattan") === city;
      if (globeTransitionStartedAt && globeTransitionDirection === "in") return globeTransitionCity === city;
      const view = pendingAgentDestination && getCameraView(pendingAgentDestination);
      const geographic = view && (view.kind === "landmark" ? view.neighborhood : view.id);
      return geographic && geographic !== "globe" && (isSanDiegoView(geographic) ? "san-diego" : "manhattan") === city;
    };
    let sanDiegoManuallyAdjusted = false;
    let navigateAgentCamera: (destination: CameraViewId, updateUrl?: boolean) => void = () => undefined;
    let selectLandmark: (landmark: ClickableLandmark, updateUrl?: boolean) => void = () => undefined;
    let blockedZoomStartedAt = 0;
    let blockedZoomGestureActive = false;
    let blockedZoomGestureReset = 0;
    let zoomOutGestureActive = false;
    let zoomOutGestureReset = 0;
    const blockedZoomOrigin = cameraTarget.clone();
    const blockedZoomFocus = cameraTarget.clone();
    let blockedZoomOriginZoom = camera.zoom;
    const authoredLandmarkTarget = new THREE.Vector3();
    const displayedCameraPose = () => ({ target: cameraTarget, azimuth: cameraAzimuth, height: cameraHeight, radius: cameraRadius, zoom: camera.zoom });
    const constrainDesiredCamera = (view = activeStudy) => {
      if (!isSanDiegoView(view) || !sanDiegoCoverage) return;
      const focus = view === "park-village" ? new THREE.Vector3(...(sanDiegoAnnotations.find((annotation) => annotation.view === view)?.position ?? getSanDiegoCamera(view).target)) : undefined;
      const pose = constrainCameraToCoverage({ target: desiredCameraTarget, azimuth: desiredCameraAzimuth,
        height: desiredCameraHeight, radius: desiredCameraRadius, zoom: desiredCameraZoom }, camera, sanDiegoCoverage, focus);
      desiredCameraTarget.copy(pose.target);
      desiredCameraZoom = pose.zoom;
    };
    const updateCamera = () => {
      if (isSanDiegoView(activeStudy) && sanDiegoCoverage) {
        const coverage = activeStudy === "san-diego" && globeTransitionDirection === "out"
          ? sanDiegoTransitionCoverage ?? sanDiegoCoverage : sanDiegoCoverage;
        // Enforce the displayed frame too: interpolated poses and the globe's
        // temporary 0.91 exit zoom must never reveal an empty source edge.
        const pose = constrainCameraToCoverage(displayedCameraPose(), camera, coverage);
        cameraTarget.copy(pose.target);
        camera.zoom = pose.zoom;
        Object.assign(camera, getCoverageDepthRange(pose, camera, coverage));
        camera.updateProjectionMatrix();
      }
      camera.position.set(
        cameraTarget.x + Math.sin(cameraAzimuth) * cameraRadius,
        cameraHeight,
        cameraTarget.z + Math.cos(cameraAzimuth) * cameraRadius,
      );
      camera.lookAt(cameraTarget);
      camera.updateMatrixWorld(true);
    };
    const adjustSanDiegoCamera = (gesture: FreeCameraGesture) => {
      if (!SAN_DIEGO_FREE_CAMERA_ENABLED || !isSanDiegoView(activeStudy) || globeTransitionStartedAt) return;
      const pose = adjustFreeCamera(displayedCameraPose(), gesture, camera, { width: mount.clientWidth, height: mount.clientHeight });
      cameraTarget.copy(pose.target);
      desiredCameraTarget.copy(pose.target);
      cameraAzimuth = desiredCameraAzimuth = pose.azimuth;
      cameraHeight = desiredCameraHeight = pose.height;
      cameraRadius = desiredCameraRadius = pose.radius;
      camera.zoom = desiredCameraZoom = pose.zoom;
      cameraTransitioning = false;
      blockedZoomStartedAt = 0;
      pendingAgentDestination = null;
      sanDiegoManuallyAdjusted = true;
      camera.updateProjectionMatrix();
      updateCamera();
    };
    updateCamera();
    let manhattanLoader: ReturnType<typeof startManhattanLoading> | null = null;
    let manhattanBaseReady = false;
    let geographicNavigationWait: { view: MapView; previewFrom: MapView | null } | null = null;
    let showingManhattanOverviewForCloseup = false;
    let ensureManhattan: (view: MapView) => Promise<boolean> = () => Promise.resolve(false);
    let navigationArrow: THREE.Group | null = null;
    let manhattanDestinationMarkers: THREE.Group | null = null;
    let washingtonDestinationMarker: THREE.Group | null = null;
    let unionDestinationMarker: THREE.Group | null = null;
    const neighborhoodBuildingMarkers = new Map<MapView, THREE.Group[]>([
      ["washington", []],
      ["union", []],
      ["san-diego", []],
      ["torrey-highlands", []],
    ]);
    let manhattanMarkerExitStartedAt = 0;
    let manhattanMarkerEnterStartedAt = 0;
    const manhattanMarkerDestinations = new Map<THREE.Object3D, "washington" | "union">();
    let navigationArrowSpringStartedAt = Number.POSITIVE_INFINITY;
    let navigationArrowSpringComplete = false;
    const getSanDiegoCamera = (view: MapView) => sanDiegoDistricts.get(view as SanDiegoDistrictView)?.camera ?? sanDiegoOverview;
    const getSanDiegoTarget = (view: MapView) => {
      const target = new THREE.Vector3(...getSanDiegoCamera(view).target);
      if (view === "san-diego" && mount.clientWidth < mount.clientHeight) {
        const highlands = sanDiegoDistricts.get("torrey-highlands");
        const parkVillage = sanDiegoDistricts.get("park-village");
        if (highlands && parkVillage) target.x = (highlands.markerPosition[0] + parkVillage.markerPosition[0]) / 2;
      }
      return target;
    };
    const startGeographicZoom = (view: MapView) => {
      const sanDiegoSettings = isSanDiegoView(view) ? getSanDiegoCamera(view) : null;
      const isManhattan = view === "manhattan";
      const target = sanDiegoSettings ? getSanDiegoTarget(view)
        : view === "union" ? UNION_CENTER : view === "washington" ? WASHINGTON_CENTER : MANHATTAN_CENTER;
      desiredCameraTarget.copy(target);
      desiredCameraAzimuth = sanDiegoSettings?.azimuth ?? 0;
      desiredCameraHeight = sanDiegoSettings?.height ?? (isManhattan ? MANHATTAN_CAMERA_HEIGHT : 560);
      desiredCameraRadius = sanDiegoSettings?.radius ?? (isManhattan ? MANHATTAN_CAMERA_RADIUS : 630);
      desiredCameraZoom = sanDiegoSettings?.zoom ?? (isManhattan ? 0.3 : 1);
      constrainDesiredCamera(view);
      sanDiegoManuallyAdjusted = false;
      cameraTransitioning = true;
      blockedZoomStartedAt = 0;
      return target;
    };
    const isGeographicViewReady = (view: MapView) => {
      if (view === "globe") return true;
      if (isSanDiegoView(view)) {
        return sanDiegoReady && sanDiegoModel?.lod.isReady(view) && (view !== "torrey-pines" || !!sanDiegoWaves);
      }
      return manhattanBaseReady && manhattanLoader?.isReady(view);
    };
    const showManhattanScenery = (view: MapView) => {
      manhattanLoader?.setView(view);
      if (navigationArrow) navigationArrow.visible = view === "washington" || view === "union";
      renderer.shadowMap.needsUpdate = true;
    };
    const cancelGeographicNavigation = (destination: CameraViewId) => {
      navigationGeneration += 1;
      const request = geographicNavigationWait;
      geographicNavigationWait = null;
      sanDiegoModel?.lod.cancelPendingExcept(destination);
      const target = getCameraView(destination);
      manhattanLoader?.cancelPendingExcept(target?.kind === "landmark" ? target.neighborhood : destination);
      return request;
    };
    switchStudyRef.current = (next, updateUrl = true) => {
      if (geographicNavigationWait?.view === next) return;
      cancelGeographicNavigation(next);
      if (!isGeographicViewReady(next)) {
        const generation = navigationGeneration;
        const city = getCityOverview(next);
        const previewFrom = activeStudy !== "globe" && getCityOverview(activeStudy) === city && next !== city ? activeStudy : null;
        const request = { view: next, previewFrom };
        geographicNavigationWait = request;
        reportSettledView(null);
        if (previewFrom) startGeographicZoom(next);
        // The city scenery spans both neighborhoods while their detailed tiles do not.
        if (previewFrom === "washington" || previewFrom === "union") {
          showingManhattanOverviewForCloseup = true;
          showManhattanScenery("manhattan");
        }
        const isCurrent = () => !disposed && generation === navigationGeneration && geographicNavigationWait === request;
        const preparation = city === "san-diego" ? ensureSanDiego(next, isCurrent) : ensureManhattan(next);
        void preparation.then((ready) => {
          if (!isCurrent()) return;
          geographicNavigationWait = null;
          if (ready) {
            switchStudyRef.current(next, updateUrl);
          } else {
            pendingAgentDestination = null;
            if (previewFrom) {
              setCloseupLoadError(city === "san-diego"
                ? "This San Diego district could not load. Select it again to retry."
                : "This New York neighborhood could not load. Select it again to retry.");
              startGeographicZoom(previewFrom);
            }
          }
        });
        return;
      }
      const previousStudy = activeStudy;
      activeStudy = next;
      applyQualityProfile();
      sanDiegoModel?.lod.setView(next);
      showingManhattanOverviewForCloseup = false;
      manhattanLoader?.setView(next);
      sanDiegoSky?.setView(next);
      sanDiegoWaves?.update(0, next === "torrey-pines");
      // A district switch must hide population once before skipping its frames.
      if (next !== "torrey-highlands") sanDiegoAnimations.forEach((animation) => animation.update(0, performance.now()));
      sanDiegoManuallyAdjusted = false;
      if (!isSanDiegoView(next)) { camera.near = 10; camera.far = 3500; }
      camera.updateProjectionMatrix();
      scene.visible = !isSanDiegoView(next);
      sanDiegoScene.visible = isSanDiegoView(next);
      if (isSanDiegoView(next)) sanDiegoSun.shadow.needsUpdate = true;
      clickableLandmarks.forEach((landmark) => { landmark.selected = false; landmark.hovered = false; });
      renderer.shadowMap.needsUpdate = true;
      setCurrentView(next);
      if (next === "globe") {
        if (globeTransitionDirection !== "out") {
          globeTransitionStartedAt = 0;
          globeTransitionLanded = false;
          globeTransitionDirection = null;
          cloudVeil.style.opacity = "0";
          globeCamera.position.copy(globeCameraStart);
          globeCamera.lookAt(0, 0, 0);
        }
        scene.fog = null;
        cameraLocked = false;
        cameraTransitioning = false;
        if (updateUrl) window.history.pushState({ study: next }, "", "/");
        return;
      }
      const isManhattan = next === "manhattan";
      const isSanDiego = isSanDiegoView(next);
      clickableLandmarks.forEach((landmark) => {
        landmark.selected = false;
        landmark.hovered = false;
        const cameraView = getCameraView(landmark.cameraViewId);
        landmark.glow.visible = cameraView?.kind === "landmark" && cameraView.neighborhood === next;
      });
      const nextCenter = startGeographicZoom(next);
      if (isSanDiego) {
        const districtBounds = sanDiegoDistrictBounds.get(next as SanDiegoDistrictView);
        const extent = next === "torrey-highlands" ? 1600 : districtBounds
          ? Math.max(1600, (districtBounds.max.x - districtBounds.min.x) / 2, (districtBounds.max.z - districtBounds.min.z) / 2)
          : 1600;
        // Torrey Highlands keeps main dev's fixed light and shadow settings.
        const lightTarget = next === "torrey-highlands" ? new THREE.Vector3() : nextCenter;
        sanDiegoSun.target.position.copy(lightTarget);
        sanDiegoSun.position.copy(lightTarget).add(new THREE.Vector3(-900, 1800, 800).multiplyScalar(extent / 1600));
        sanDiegoSun.castShadow = next !== "san-diego";
        sanDiegoSun.shadow.normalBias = 0;
        Object.assign(sanDiegoSun.shadow.camera, { left: -extent, right: extent, top: extent, bottom: -extent, far: 5000 * extent / 1600 });
        sanDiegoSun.shadow.camera.updateProjectionMatrix();
      }
      scene.fog = isManhattan ? null : new THREE.Fog(0x354345, 920, 1700);
      cameraLocked = false;
      if (navigationArrow) {
        navigationArrow.visible = !isManhattan && !isSanDiego;
        navigationArrow.position.x = next === "union" ? UNION_ARROW_POSITION.x : WASHINGTON_ARROW_POSITION.x;
        navigationArrow.position.z = next === "union" ? UNION_ARROW_POSITION.y : WASHINGTON_ARROW_POSITION.y;
        navigationArrow.rotation.y = next === "union" ? Math.PI - 0.754 : -0.754;
      }
      if (manhattanDestinationMarkers) {
        if (isManhattan) {
          manhattanMarkerExitStartedAt = 0;
          manhattanMarkerEnterStartedAt = previousStudy === "washington" || previousStudy === "union"
            ? performance.now()
            : 0;
          manhattanDestinationMarkers.visible = true;
          manhattanDestinationMarkers.traverse((object) => {
            if (object instanceof THREE.Sprite) object.material.opacity = manhattanMarkerEnterStartedAt ? 0 : 1;
          });
        } else if (previousStudy === "manhattan") {
          manhattanMarkerEnterStartedAt = 0;
          manhattanMarkerExitStartedAt = performance.now();
          manhattanDestinationMarkers.visible = true;
        } else {
          manhattanDestinationMarkers.visible = false;
        }
      }
      neighborhoodBuildingMarkers.forEach((markers, view) => {
        markers.forEach((marker) => { marker.visible = next === view; });
      });
      if (!isManhattan && !isSanDiego && !neighborhoodBirdsLoaded) {
        skyTravelers.push(...createNeighborhoodBirdTravelers(scene));
        neighborhoodBirdsLoaded = true;
      }
      if (updateUrl) window.history.pushState({ study: next }, "", "/");
    };
    const handlePopState = (event: PopStateEvent) => {
      const destination = event.state?.view ?? event.state?.study ?? "globe";
      navigateAgentCamera(getCameraView(destination) ? destination : "globe", false);
    };
    window.addEventListener("popstate", handlePopState);
    const handleAgentCommand = (event: Event) => {
      const command = (event as CustomEvent<AgentCommand>).detail;
      if (command?.type === "navigate_map") navigateAgentCamera(command.destination);
    };
    window.addEventListener(AGENT_COMMAND_EVENT, handleAgentCommand);
    window.history.replaceState({ study: "globe" }, "", "/");

    const rendererState = createMapRenderer();
    const { renderer, minimumPixelRatio, maximumPixelRatio } = rendererState;
    let { activePixelRatio } = rendererState;
    let qualityProfile = getMapQualityProfile(activeStudy, readMapDeviceCapabilities());
    let qualityView: MapView = activeStudy;

    scene.add(new THREE.HemisphereLight(0xfff4dc, 0x87908c, 1.9));
    navigationArrow = createWorldNavigationArrow();
    if (isUnion) {
      navigationArrow.position.set(UNION_ARROW_POSITION.x, NAVIGATION_ARROW_Y, UNION_ARROW_POSITION.y);
      navigationArrow.rotation.y = Math.PI - 0.754;
    }
    navigationArrow.visible = false;
    navigationArrow.scale.setScalar(0.001);
    scene.add(navigationArrow);
    manhattanDestinationMarkers = new THREE.Group();
    manhattanDestinationMarkers.name = "Manhattan neighborhood destination markers";
    washingtonDestinationMarker = createManhattanDestinationMarker(
      "washington",
    );
    washingtonDestinationMarker.position.set(WASHINGTON_PARK_VISUAL_CENTER.x, 8, WASHINGTON_PARK_VISUAL_CENTER.y);
    unionDestinationMarker = createManhattanDestinationMarker(
      "union",
    );
    unionDestinationMarker.position.set(UNION_PARK_VISUAL_CENTER.x, 8, UNION_PARK_VISUAL_CENTER.y);
    manhattanDestinationMarkers.add(washingtonDestinationMarker, unionDestinationMarker);
    manhattanDestinationMarkers.visible = false;
    manhattanMarkerDestinations.set(washingtonDestinationMarker, "washington");
    manhattanMarkerDestinations.set(unionDestinationMarker, "union");
    scene.add(manhattanDestinationMarkers);
    const sun = new THREE.DirectionalLight(0xffdca8, 1.4);
    sun.position.copy(parkCenter).add(new THREE.Vector3(-720, 1080, 460));
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -560;
    sun.shadow.camera.right = 560;
    sun.shadow.camera.top = 560;
    sun.shadow.camera.bottom = -560;
    sun.shadow.bias = -0.00015;
    sun.shadow.radius = 6;
    scene.add(sun);
    let skyTravelers: SkyTraveler[] = [];
    let neighborhoodBirdsLoaded = false;
    const ambientAnimations: AmbientAnimation[] = [];
    const sanDiegoAnimations: AmbientAnimation[] = [];
    let sanDiegoRevealAt = Number.POSITIVE_INFINITY;
    const arrivingTiles: SpringArrival[] = [];
    const queueSpringArrival = (
      root: THREE.Object3D,
      delay = 0,
      rise = 34,
      fade = false,
      durationMs?: number,
    ) => {
      const materials: THREE.Material[] = [];
      root.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.updateMatrix();
        object.matrixAutoUpdate = false;
        if (!fade) return;
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          material.transparent = fade;
          material.opacity = fade ? 0 : 1;
          material.depthWrite = !fade;
          materials.push(material);
        }
      });
      const targetY = root.position.y;
      root.matrixAutoUpdate = true;
      root.position.y = targetY - rise;
      root.visible = false;
      arrivingTiles.push({
        root,
        materials,
        startedAt: performance.now() + delay,
        distance: 0,
        rise,
        fade,
        targetY,
        durationMs,
      });
    };
    const clickableLandmarks: ClickableLandmark[] = [];
    const newYorkLandmarks: ClickableLandmark[] = [];
    const sanDiegoLandmarks: ClickableLandmark[] = [];
    const landmarkByRoot = new Map<THREE.Object3D, ClickableLandmark>();
    const raycastRoots: THREE.Object3D[] = [];
    const fittedLandmarkZoom = (landmark: ClickableLandmark, maximumZoom: number) => getLandmarkFitZoom({
      root: landmark.root,
      camera,
      target: desiredCameraTarget,
      azimuth: desiredCameraAzimuth,
      height: desiredCameraHeight,
      radius: desiredCameraRadius,
      maximumZoom,
    });
    const registerClickableLandmark = (root: THREE.Object3D, parent: THREE.Object3D = scene) => {
      const cameraView = getLandmarkCameraViewForRoot(root.name); if (!cameraView) throw new Error(`Interactive landmark ${root.name} has no registered camera view.`);
      const isSanDiego = isSanDiegoView(cameraView.id);
      if (isSanDiego && !(root instanceof THREE.Mesh)) throw new Error("San Diego landmarks must be merged meshes.");
      const glow = isSanDiego ? createSanDiegoLandmarkGlow(root as THREE.Mesh) : createBuildingGlow(root);
      glow.visible = activeStudy === cameraView.neighborhood;
      root.add(glow);
      if (root.parent !== parent) parent.add(root);
      const landmark = { root, glow, cameraViewId: cameraView.id, baseY: root.position.y, hovered: false, selected: false };
      clickableLandmarks.push(landmark);
      (isSanDiego ? sanDiegoLandmarks : newYorkLandmarks).push(landmark);
      landmarkByRoot.set(root, landmark);
      raycastRoots.push(root);
      if (activeStudy === cameraView.neighborhood) renderer.shadowMap.needsUpdate = true;
      return landmark;
    };
    const addNeighborhoodBuildingMarker = (
      view: "washington" | "union" | "torrey-highlands",
      landmark: ClickableLandmark,
    ) => {
      landmark.root.updateWorldMatrix(true, true);
      const bounds = new THREE.Box3().setFromObject(landmark.root);
      const center = bounds.getCenter(new THREE.Vector3());
      const marker = createManhattanDestinationMarker(
        view === "torrey-highlands" ? "san-diego" : view,
        view === "torrey-highlands" ? 0.65 : 0.25,
      );
      marker.position.set(center.x, bounds.max.y - 4, center.z);
      marker.userData.baseY = marker.position.y;
      marker.visible = activeStudy === view;
      neighborhoodBuildingMarkers.get(view)?.push(marker);
      landmarkByRoot.set(marker, landmark);
      raycastRoots.push(marker);
      (isSanDiegoView(view) ? sanDiegoScene : scene).add(marker);
    };
    const rollbackNewYorkLandmarkRegistration = () => {
      const markers = ["washington", "union"].flatMap((view) => neighborhoodBuildingMarkers.get(view as MapView) ?? []);
      const glows = newYorkLandmarks.map((landmark) => landmark.glow);
      [...markers, ...glows].forEach((root) => root.removeFromParent());
      disposeSceneObjects([...markers, ...glows]);
      const removed = new Set([...markers, ...newYorkLandmarks.map((landmark) => landmark.root)]);
      for (let index = raycastRoots.length - 1; index >= 0; index--) {
        if (removed.has(raycastRoots[index])) raycastRoots.splice(index, 1);
      }
      for (const root of removed) landmarkByRoot.delete(root);
      for (let index = clickableLandmarks.length - 1; index >= 0; index--) {
        if (newYorkLandmarks.includes(clickableLandmarks[index])) clickableLandmarks.splice(index, 1);
      }
      neighborhoodBuildingMarkers.set("washington", []);
      neighborhoodBuildingMarkers.set("union", []);
      newYorkLandmarks.length = 0;
    };
    const clearSanDiegoLandmarkRegistration = () => {
      const markers = neighborhoodBuildingMarkers.get("torrey-highlands") ?? [];
      markers.forEach((marker) => marker.removeFromParent());
      disposeSceneObjects(markers);
      for (let index = raycastRoots.length - 1; index >= 0; index--) {
        const landmark = landmarkByRoot.get(raycastRoots[index]);
        if (landmark && isSanDiegoView(landmark.cameraViewId)) raycastRoots.splice(index, 1);
      }
      landmarkByRoot.forEach((landmark, root) => { if (isSanDiegoView(landmark.cameraViewId)) landmarkByRoot.delete(root); });
      for (let index = clickableLandmarks.length - 1; index >= 0; index--) {
        if (isSanDiegoView(clickableLandmarks[index].cameraViewId)) clickableLandmarks.splice(index, 1);
      }
      neighborhoodBuildingMarkers.set("torrey-highlands", []);
      sanDiegoAnimations.length = 0;
      sanDiegoLandmarks.length = 0;
    };
    const prepareSanDiegoDetail = (detail: SanDiegoDetail) => {
      if (detail.kind === "region") {
        sanDiegoRegionalGroup = detail.group;
        return;
      }
      try {
        if (detail.landmarks.some((entry) => getLandmarkCameraViewForRoot(entry.root.name)?.id !== entry.cameraViewId)) {
          throw new Error("San Diego is missing its registered landmark roots.");
        }
        sanDiegoAnimations.push(...detail.createPopulation(() => activeStudy === "torrey-highlands", () => sanDiegoRevealAt));
        for (const entry of detail.landmarks) {
          // Preserve each source root's parent transform and exact merged geometry.
          const landmark = registerClickableLandmark(entry.root, entry.root.parent ?? detail.group);
          addNeighborhoodBuildingMarker("torrey-highlands", landmark);
        }
      } catch (error) {
        clearSanDiegoLandmarkRegistration();
        throw error;
      }
    };
    const ensureSanDiegoOverview = () => {
      if (sanDiegoReady) return Promise.resolve(true);
      if (sanDiegoLoading) return sanDiegoLoading;
      let loadedScene: SanDiegoScene | null = null;
      const previousSkyRoots = new Set(sanDiegoSkyScene.children);
      setStatus("");
      sanDiegoLoading = import("../san-diego/load-scene")
        .then(({ loadSanDiegoScene }) => disposed ? null : loadSanDiegoScene({ signal: sanDiegoAbortController.signal }))
        .then((loaded) => {
          if (!loaded) return false;
          if (disposed) { loaded.lod.dispose(); return false; }
          loadedScene = loaded;
          sanDiegoSky = createSanDiegoSky(sanDiegoSkyScene, loaded.districts, reducedMotion);
          sanDiegoScene.add(loaded.group);
          sanDiegoOverview = loaded.overview;
          sanDiegoCoverage = new THREE.Box3(new THREE.Vector3(...loaded.coverageBounds.min), new THREE.Vector3(...loaded.coverageBounds.max));
          sanDiegoTransitionCoverage = new THREE.Box3(new THREE.Vector3(...loaded.transitionCoverageBounds.min), new THREE.Vector3(...loaded.transitionCoverageBounds.max));
          for (const district of loaded.districts) {
            sanDiegoDistricts.set(district.id, district);
            sanDiegoDistrictBounds.set(district.id, new THREE.Box3(new THREE.Vector3(...district.bounds.min), new THREE.Vector3(...district.bounds.max)));
            const marker = createSanDiegoDistrictMarker(district.label);
            marker.position.set(...district.markerPosition);
            marker.userData.baseY = marker.position.y;
            marker.visible = false;
            sanDiegoDistrictMarkers.set(marker, district.id);
            neighborhoodBuildingMarkers.get("san-diego")?.push(marker);
            sanDiegoScene.add(marker);
          }
          sanDiegoAnnotations.push(...loaded.annotations);
          sanDiegoModel = loaded;
          sanDiegoReady = true;
          sanDiegoSun.shadow.needsUpdate = true;
          if (isSanDiegoView(activeStudy)) renderer.shadowMap.needsUpdate = true;
          if (isCityRequestCurrent("san-diego")) setStatus("");
          return true;
        }).catch((error) => {
          loadedScene?.lod.dispose();
          const roots = [...(neighborhoodBuildingMarkers.get("san-diego") ?? []),
            ...sanDiegoSkyScene.children.filter((root) => !previousSkyRoots.has(root))];
          roots.forEach((root) => root.removeFromParent());
          disposeSceneObjects(roots);
          neighborhoodBuildingMarkers.set("san-diego", []);
          sanDiegoDistrictMarkers.clear();
          sanDiegoDistrictBounds.clear();
          sanDiegoDistricts.clear();
          sanDiegoAnnotations.length = 0;
          sanDiegoCoverage = null;
          sanDiegoTransitionCoverage = null;
          sanDiegoSky = null;
          sanDiegoModel = null;
          if (!disposed && !isAbortError(error)) {
            console.error("[San Diego] Scene loading failed", error);
            if (isCityRequestCurrent("san-diego")) setStatus("San Diego could not load. Select its globe marker to try again.");
          }
          return false;
        }).finally(() => { sanDiegoLoading = null; });
      return sanDiegoLoading;
    };
    ensureSanDiego = async (view = "san-diego", isCurrent = () => true) => {
      if (!await ensureSanDiegoOverview() || disposed || !isCurrent() || !sanDiegoModel) return false;
      try {
        await sanDiegoModel.lod.ensure(view, prepareSanDiegoDetail);
        if (disposed || !isCurrent()) return false;
        // Park Village shares regional detail but never pays for the ocean surface sampling.
        if (view === "torrey-pines" && !sanDiegoWaves && sanDiegoRegionalGroup) {
          sanDiegoWaves = createTorreyPinesWaves(sanDiegoRegionalGroup);
        }
        sanDiegoSun.shadow.needsUpdate = true;
        if (isSanDiegoView(activeStudy)) renderer.shadowMap.needsUpdate = true;
        setStatus("");
        return true;
      } catch (error) {
        if (!disposed && isCurrent() && !isAbortError(error)) {
          console.error("[San Diego] District loading failed", error);
        }
        return false;
      }
    };
    const timer = new THREE.Timer();
    timer.connect(document);

    let manhattanBaseLoading: Promise<void> | null = null;
    const wantsManhattanBase = () => !disposed && (
      activeStudy === "manhattan" || activeStudy === "washington" || activeStudy === "union"
      || (geographicNavigationWait !== null && !isSanDiegoView(geographicNavigationWait.view))
      || (globeTransitionStartedAt > 0 && globeTransitionDirection === "in" && globeTransitionCity === "manhattan")
    );
    const ensureManhattanBase = () => {
      if (manhattanBaseReady) return Promise.resolve();
      if (manhattanBaseLoading) return manhattanBaseLoading;
      manhattanBaseLoading = (async () => {
        const { createHudsonWaterAndPier, createEastRiverWaterAndPiers } = await import("../manhattan/waterfront");
        if (!wantsManhattanBase()) throw new DOMException("New York preparation was cancelled", "AbortError");
        const base = new THREE.Group();
        base.name = "Prepared New York ground and waterfront";
        const arrivalStart = arrivingTiles.length;
        let installed = false;
        try {
          const sidewalkMaterial = new THREE.MeshStandardMaterial({
            color: 0xaaa9a1, roughness: 1, stencilWrite: true,
            stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc,
          });
          const ground = new THREE.Mesh(new THREE.PlaneGeometry(5200, 5200), sidewalkMaterial);
          ground.rotation.x = -Math.PI / 2;
          ground.position.copy(parkCenter).setY(0.68);
          ground.receiveShadow = true;
          base.add(ground);
          const hudsonWaterAndPier = createHudsonWaterAndPier();
          base.add(hudsonWaterAndPier);
          const eastRiverWaterAndPiers = createEastRiverWaterAndPiers();
          base.add(eastRiverWaterAndPiers);
          const hudsonWater = hudsonWaterAndPier.children.find((child) => child.name.includes("Hudson River surface"));
          const eastRiverWater = eastRiverWaterAndPiers.children.find((child) => child.name.includes("East River surface"));
          const waterArrivalDelayMs = 260, waterArrivalDurationMs = 260;
          if (hudsonWater) queueSpringArrival(hudsonWater, waterArrivalDelayMs, 0, true, waterArrivalDurationMs);
          if (eastRiverWater) queueSpringArrival(eastRiverWater, waterArrivalDelayMs, 0, true, waterArrivalDurationMs);
          const waterfrontArrivalDelayMs = waterArrivalDelayMs + waterArrivalDurationMs + 80;
          hudsonWaterAndPier.children.filter((child) => child !== hudsonWater)
            .forEach((child, index) => queueSpringArrival(child, waterfrontArrivalDelayMs + index * 35, 22));
          eastRiverWaterAndPiers.children.filter((child) => child !== eastRiverWater)
            .forEach((child, index) => queueSpringArrival(child, waterfrontArrivalDelayMs + 60 + index * 24, 22));
          scene.add(base);
          manhattanBaseReady = true;
          installed = true;
        } finally {
          if (!installed) {
            arrivingTiles.splice(arrivalStart);
            base.removeFromParent();
            disposeSceneObjects([base]);
          }
        }
      })().finally(() => { manhattanBaseLoading = null; });
      return manhattanBaseLoading;
    };

    manhattanLoader = startManhattanLoading({
      isDisposed: () => disposed,
      getActiveStudy: () => activeStudy,
      scene,
      skyOverlayScene,
      renderer,
      ambientAnimations,
      waitForVisible,
      yieldToMainThread,
      registerClickableLandmark,
      addNeighborhoodBuildingMarker,
      rollbackLandmarkRegistration: rollbackNewYorkLandmarkRegistration,
      setSkyTravelers: (travelers) => { skyTravelers = travelers; },
      setNavigationArrowSpringStartedAt: (startedAt) => { navigationArrowSpringStartedAt = startedAt; },
    });
    ensureManhattan = async (view) => {
      const requestedNavigation = navigationGeneration, requestedEntry = cityEntryGeneration;
      const isCurrent = () => wantsManhattanBase() && requestedNavigation === navigationGeneration
        && requestedEntry === cityEntryGeneration;
      try {
        await Promise.all([
          ensureManhattanBase(),
          view === "washington" || view === "union"
            ? manhattanLoader!.ensureNeighborhood(view) : manhattanLoader!.ensureOverview(),
        ]);
        if (!isCurrent()) return false;
        // The city is prepared under the veil. Finalize the existing waterfront
        // arrivals too so the reveal never exposes queued geometry streaming in.
        animateArrivals(arrivingTiles, performance.now() + 10000, renderer);
        setStatus("");
        return true;
      } catch (error) {
        if (isCurrent() && !isAbortError(error)) {
          console.error("[New York] Destination preparation failed", error);
          if (view === "manhattan") setStatus("New York could not load. Select the destination again to retry.");
        }
        return false;
      }
    };

    const resize = () => {
      if (!mount.clientWidth || !mount.clientHeight) return;
      applyQualityProfile();
      recordRenderCost.resetSamples();
      const referenceHeight = 546, referenceAspect = 1935 / 935, viewportAspect = mount.clientWidth / mount.clientHeight;
      const width = Math.min(referenceHeight * referenceAspect, referenceHeight * viewportAspect);
      const height = width / viewportAspect;
      camera.left = -width / 2;
      camera.right = width / 2;
      camera.top = height / 2;
      camera.bottom = -height / 2;
      camera.updateProjectionMatrix();
      if (isSanDiegoView(activeStudy) && !sanDiegoManuallyAdjusted) {
        const framingView = geographicNavigationWait?.previewFrom ? geographicNavigationWait.view : activeStudy;
        if (cameraLocked) {
          const landmark = clickableLandmarks.find((candidate) => candidate.selected);
          const view = landmark && getCameraView(landmark.cameraViewId);
          if (landmark && view?.kind === "landmark") {
            desiredCameraTarget.copy(authoredLandmarkTarget);
            desiredCameraZoom = fittedLandmarkZoom(landmark, view.zoom);
          }
        } else {
          desiredCameraTarget.copy(getSanDiegoTarget(framingView));
          desiredCameraZoom = getSanDiegoCamera(framingView).zoom;
        }
        constrainDesiredCamera(framingView);
        if (sanDiegoReady) {
          // A settled resize adopts its safe framing before the next render;
          // an in-flight resize keeps its motion while constraining this frame.
          if (!cameraTransitioning && !globeTransitionStartedAt) {
            cameraTarget.copy(desiredCameraTarget);
            camera.zoom = desiredCameraZoom;
          }
          updateCamera();
          cameraTransitioning = true;
        }
      }
      const halfPixelWorld = 0.5 * width / (mount.clientWidth * 0.3);
      if (washingtonDestinationMarker) {
        washingtonDestinationMarker.position.x = WASHINGTON_PARK_VISUAL_CENTER.x + halfPixelWorld;
      }
      if (unionDestinationMarker) {
        unionDestinationMarker.position.x = UNION_PARK_VISUAL_CENTER.x + halfPixelWorld;
      }
      globeCamera.aspect = mount.clientWidth / mount.clientHeight;
      globeCamera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    const recordRenderCost = createAdaptiveResolution({
      renderer,
      minimumPixelRatio,
      maximumPixelRatio,
      initialPixelRatio: activePixelRatio,
      resize: () => renderer.setSize(mount.clientWidth, mount.clientHeight),
      report: (pixelRatio, averageRenderMs) => {
        activePixelRatio = pixelRatio;
        logLoad("Adaptive resolution changed", { pixelRatio, averageRenderMs });
      },
    });
    applyQualityProfile = () => {
      const next = getMapQualityProfile(activeStudy, readMapDeviceCapabilities());
      const changed = qualityView !== activeStudy
        || next.minimumPixelRatio !== qualityProfile.minimumPixelRatio
        || next.maximumPixelRatio !== qualityProfile.maximumPixelRatio;
      if (changed) {
        qualityView = activeStudy;
        recordRenderCost.setLimits(next);
      }
      qualityProfile = next;
      if (sanDiegoSun.shadow.mapSize.x !== next.sanDiegoShadowMapSize) {
        // Release both render targets before changing dimensions; Three otherwise
        // retains an allocated target at its original size.
        sanDiegoSun.shadow.dispose();
        sanDiegoSun.shadow.map = null;
        sanDiegoSun.shadow.mapPass = null;
        sanDiegoSun.shadow.mapSize.set(next.sanDiegoShadowMapSize, next.sanDiegoShadowMapSize);
        sanDiegoSun.shadow.needsUpdate = true;
        renderer.shadowMap.needsUpdate = true;
      }
      return undefined;
    };
    const coarsePointerQuery = window.matchMedia("(pointer: coarse)");
    coarsePointerQuery.addEventListener("change", applyQualityProfile);
    window.addEventListener("resize", resize);
    const observer = new ResizeObserver(resize);
    observer.observe(mount);
    resize();
    // Do not expose the renderer's cleared backing buffer. Present the canvas
    // only after its first land-and-riverbed frame has been rendered.
    renderer.render(globeScene, globeCamera);
    mount.appendChild(renderer.domElement);
    mount.appendChild(cloudVeil);
    logLoad("Renderer ready", {
      pixelRatio: renderer.getPixelRatio(),
      viewport: `${mount.clientWidth}x${mount.clientHeight}`,
    });

    const viewportLifecycle = createViewportLifecycle({
      mount,
      timer,
      isDisposed: () => disposed,
      visibilityWaiters,
      requestFrame: () => requestAnimationFrame(animate),
      cancelFrame: (activeFrame) => cancelAnimationFrame(activeFrame),
    });
    const { shouldAnimate, startAnimation } = viewportLifecycle;

    const {
      globeDestinationAtPointer,
      landmarkAtPointer,
      navigationAtPointer,
      manhattanMarkerAtPointer,
      parkDestinationAtPointer,
      districtDestinationAtPointer,
      pointerPlane,
      pointerWorld,
      raycaster,
      updatePointerRay,
    } = createHitTesting({
      renderer,
      camera,
      globeCamera,
      globeMarkers,
      raycastRoots,
      landmarkByRoot,
      manhattanMarkerDestinations,
      sanDiegoDistrictMarkers,
      sanDiegoDistrictBounds,
      getActiveView: () => activeStudy,
      isGlobeTransitioning: () => globeTransitionStartedAt > 0,
      getNavigationArrow: () => navigationArrow,
      getDestinationMarkers: () => manhattanDestinationMarkers,
    });
    const resetCityEntry = () => {
      cityEntryGeneration += 1;
      cityEntryReady = false;
      globeTransitionStartedAt = 0;
      globeTransitionDirection = null;
      globeTransitionLanded = false;
      cloudVeil.style.opacity = "0";
      globe.quaternion.copy(globeHomeQuaternion);
      globeOrbitYaw = globeOrbitPitch = 0;
      setGlobeCameraDistance(GLOBE_START_CAMERA_DISTANCE);
    };
    const enterCityFromGlobe = (destination: CityOverview, updateUrl = true) => {
      if (activeStudy !== "globe" || globeTransitionStartedAt) return;
      const entryGeneration = ++cityEntryGeneration;
      cityEntryReady = false;
      // Invalidate synchronously: cancellation or failure may beat the next frame.
      reportSettledView(null);
      setStatus("");
      mapAudio.playGlobeTransition();
      globeTransitionStartedAt = performance.now();
      globeTransitionDirection = "in";
      globeTransitionCity = destination;
      globeTransitionLanded = false;
      globeTransitionStartQuaternion.copy(globe.quaternion);
      globeTransitionTargetQuaternion.copy(cityGlobeQuaternions[destination]);
      const preparation = destination === "san-diego" ? ensureSanDiego() : ensureManhattan("manhattan");
      void preparation.then((ready) => {
        if (disposed || entryGeneration !== cityEntryGeneration) return;
        if (ready) cityEntryReady = true;
        else { resetCityEntry(); pendingAgentDestination = null; }
      });
      if (updateUrl) window.history.pushState({ study: destination }, "", "/");
      renderer.domElement.style.cursor = "default";
    };
    const enterGlobeFromCity = (updateUrl = true) => {
      if ((activeStudy !== "manhattan" && activeStudy !== "san-diego") || globeTransitionStartedAt) return;
      cancelGeographicNavigation("globe");
      setCloseupLoadError("");
      if (updateUrl) pendingAgentDestination = null;
      mapAudio.playGlobeTransition();
      globeTransitionCity = activeStudy;
      globeTransitionTargetQuaternion.copy(cityGlobeQuaternions[activeStudy]);
      globeTransitionStartedAt = performance.now();
      globeTransitionDirection = "out";
      globeTransitionLanded = false;
      reverseTransitionStartZoom = camera.zoom;
      cameraTransitioning = false;
      blockedZoomStartedAt = 0;
      if (updateUrl) window.history.pushState({ study: "globe" }, "", "/");
      renderer.domElement.style.cursor = "default";
    };
    const advancePendingNavigation = () => {
      if (!pendingAgentDestination || globeTransitionStartedAt || cameraTransitioning || geographicNavigationWait) return;
      const current = clickableLandmarks.find((landmark) => landmark.selected)?.cameraViewId ?? activeStudy;
      const next = getNextNavigationView(current, pendingAgentDestination);
      if (!next) { pendingAgentDestination = null; return; }
      if (activeStudy === "globe") { enterCityFromGlobe(getCityOverview(next), false); return; }
      if (next === "globe") { enterGlobeFromCity(false); return; }
      const cameraView = getCameraView(next);
      if (cameraView?.kind === "landmark") {
        const landmark = clickableLandmarks.find((candidate) => candidate.cameraViewId === cameraView.id);
        if (landmark) selectLandmark(landmark, false);
      } else if (cameraView?.kind === "geographic") {
        switchStudyRef.current(cameraView.id, false);
        if (activeStudy === next && next === pendingAgentDestination) pendingAgentDestination = null;
      }
    };
    navigateAgentCamera = (destination, updateUrl = true) => {
      if (!getCameraView(destination)) return;
      setCloseupLoadError("");
      const previewFrom = cancelGeographicNavigation(destination)?.previewFrom;
      if (activeStudy === "globe" && globeTransitionDirection === "in"
        && (destination === "globe" || getCityOverview(destination) !== globeTransitionCity)) resetCityEntry();
      pendingAgentDestination = destination;
      if (updateUrl) window.history.pushState({ view: destination }, "", "/");
      if (previewFrom) {
        if (destination === previewFrom) startGeographicZoom(previewFrom);
        else cameraTransitioning = false;
      }
      advancePendingNavigation();
    };
    selectLandmark = (landmark, updateUrl = true) => {
      const cameraView = getCameraView(landmark.cameraViewId);
      if (!cameraView || cameraView.kind !== "landmark" || cameraView.neighborhood !== activeStudy) return;
      pendingAgentDestination = null;
      cancelGeographicNavigation(cameraView.id);
      sanDiegoManuallyAdjusted = false;
      if (updateUrl) window.history.pushState({ view: cameraView.id }, "", "/");
      clickableLandmarks.forEach((candidate) => { candidate.selected = candidate === landmark; });
      landmark.root.updateWorldMatrix(true, true);
      const center = new THREE.Box3().setFromObject(landmark.root).getCenter(new THREE.Vector3());
      desiredCameraTarget.set(center.x, Math.max(18, center.y * 0.72), center.z);
      if (cameraView.targetOffset) desiredCameraTarget.add(new THREE.Vector3(...cameraView.targetOffset));
      desiredCameraAzimuth = cameraView.azimuth;
      desiredCameraHeight = cameraView.height;
      desiredCameraRadius = cameraView.radius;
      if (cameraView.elevationAngleOffset) {
        const originalElevation = Math.atan2(cameraView.height - desiredCameraTarget.y, desiredCameraRadius);
        desiredCameraHeight = desiredCameraTarget.y
          + Math.tan(originalElevation + cameraView.elevationAngleOffset) * desiredCameraRadius;
      }
      desiredCameraZoom = isSanDiegoView(activeStudy)
        ? fittedLandmarkZoom(landmark, cameraView.zoom)
        : cameraView.zoom;
      authoredLandmarkTarget.copy(desiredCameraTarget);
      constrainDesiredCamera();
      cameraLocked = true;
      cameraTransitioning = true;
      blockedZoomStartedAt = 0;
      setCurrentView(cameraView.id);
    };
    const zoomOutOneLevel = () => {
      if (globeTransitionStartedAt) return;
      const preview = geographicNavigationWait?.previewFrom ? geographicNavigationWait.view : null;
      const selected = clickableLandmarks.find((landmark) => landmark.selected);
      const parent = getParentMapView(preview ?? selected?.cameraViewId ?? activeStudy);
      if (parent === "globe") {
        // Let the overview finish its return before another gesture can leave the city.
        if (!cameraTransitioning) enterGlobeFromCity();
      } else if (parent) {
        cameraTransitioning = false;
        navigateAgentCamera(parent);
        renderer.domElement.style.cursor = "default";
      }
    };
    freeCameraActionsRef.current = {
      reset: () => {
        if (!isSanDiegoView(activeStudy) || globeTransitionStartedAt) return;
        pendingAgentDestination = null;
        const selected = clickableLandmarks.find((landmark) => landmark.selected);
        if (selected) selectLandmark(selected, false);
        else switchStudyRef.current(activeStudy, false);
        setCameraCopyStatus("");
        setCameraCopyFallback("");
      },
      snapshot: () => isSanDiegoView(activeStudy)
        ? serializeFreeCamera(clickableLandmarks.find((landmark) => landmark.selected)?.cameraViewId ?? activeStudy, displayedCameraPose())
        : null,
    };

    const cancelPendingNavigation = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (activeStudy === "globe" && globeTransitionDirection === "in") {
        navigateAgentCamera("globe");
      } else if (geographicNavigationWait) {
        zoomOutOneLevel();
      } else return;
      // This Escape cancels travel; keep the restored guide caption visible
      // instead of also reaching the avatar shell's dismissal listener.
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    window.addEventListener("keydown", cancelPendingNavigation, { capture: true });

    const inputController = createInputController({
      renderer,
      clickableLandmarks,
      globeDestinationAtPointer,
      landmarkAtPointer,
      navigationAtPointer,
      manhattanMarkerAtPointer,
      parkDestinationAtPointer,
      districtDestinationAtPointer,
      getActiveView: () => activeStudy,
      getCameraLocked: () => cameraLocked,
      isFreeCameraEnabled: () => SAN_DIEGO_FREE_CAMERA_ENABLED && isSanDiegoView(activeStudy),
      orbitFreeCamera: (deltaX, deltaY) => adjustSanDiegoCamera({ kind: "orbit", deltaX, deltaY }),
      panFreeCamera: (deltaX, deltaY) => adjustSanDiegoCamera({ kind: "pan", deltaX, deltaY }),
      zoomFreeCamera: (delta) => adjustSanDiegoCamera({ kind: "zoom", delta }),
      isGlobeTransitioning: () => globeTransitionStartedAt > 0,
      getGlobeCameraDistance: () => globeCameraDistance,
      getFacingGlobeDestination: () => globeMarkerStates.find((entry) => entry.facing > 0.94)?.destination ?? null,
      enterCityFromGlobe,
      zoomOutOneLevel,
      blockGlobeZoom,
      zoomGlobeOut,
      rotateGlobe: (yaw, pitch) => {
        globeOrbitYaw += yaw;
        globeOrbitPitch = THREE.MathUtils.clamp(
          globeOrbitPitch + pitch,
          -THREE.MathUtils.degToRad(85),
          THREE.MathUtils.degToRad(85),
        );
        updateGlobeOrbit();
      },
      rotateNeighborhood: (deltaX) => {
        if (geographicNavigationWait?.previewFrom) return;
        cameraAzimuth -= deltaX * 0.005;
        desiredCameraAzimuth = cameraAzimuth;
        if (isSanDiegoView(activeStudy) && cameraLocked) {
          const selected = sanDiegoLandmarks.find((landmark) => landmark.selected);
          const view = selected && getCameraView(selected.cameraViewId);
          if (selected && view?.kind === "landmark") camera.zoom = desiredCameraZoom = fittedLandmarkZoom(selected, view.zoom);
        }
        updateCamera();
        if (isSanDiegoView(activeStudy)) {
          desiredCameraTarget.copy(cameraTarget);
          desiredCameraZoom = camera.zoom;
        }
      },
      switchView: (view) => navigateAgentCamera(view),
      selectLandmark,
      triggerBlockedZoom: (event) => {
        updatePointerRay(event);
        blockedZoomOrigin.copy(cameraTarget);
        blockedZoomOriginZoom = camera.zoom;
        if (raycaster.ray.intersectPlane(pointerPlane, pointerWorld)) {
          blockedZoomFocus.copy(pointerWorld).setY(cameraTarget.y);
        } else blockedZoomFocus.copy(cameraTarget);
        blockedZoomStartedAt = performance.now();
      },
    });

    let previousRender = 0;
    function animate(now = performance.now()) {
      if (!shouldAnimate()) {
        viewportLifecycle.markAnimationStopped();
        return;
      }
      frame = requestAnimationFrame(animate);
      viewportLifecycle.setFrame(frame);
      const interactionNeedsFullFrameRate = inputController.isDragging()
        || inputController.isGlobeDragging()
        || now < inputController.getInteractionFullRateUntil()
        || cameraTransitioning
        || blockedZoomStartedAt > 0
        || globeTransitionStartedAt > 0;
      const maximumFrameRate = interactionNeedsFullFrameRate ? qualityProfile.maximumFrameRate : 30;
      if (maximumFrameRate && now - previousRender + 0.5 < 1000 / maximumFrameRate) return;
      previousRender = now;
      timer.update();
      const delta = Math.min(timer.getDelta(), 0.05);
      const elapsed = timer.getElapsed();
      const interactionEase = 1 - Math.exp(-delta * 9);
      if (activeStudy === "globe") {
        animateGlobeClouds(globeClouds, delta, globeCloudLocalDown, globeCloudInward);
        animateGlobeTravelers(globeTravelers, delta, elapsed);
        if (!globeTransitionStartedAt && !inputController.isGlobeDragging()) {
          globeOrbitYaw += delta * 0.018;
          updateGlobeOrbit();
        }
      }
      if (activeStudy === "globe") {
        globeCameraDirection.copy(globeCamera.position).normalize();
        for (const entry of globeMarkerStates) {
          entry.marker.getWorldPosition(markerWorldPosition);
          entry.facing = markerWorldPosition.normalize().dot(globeCameraDirection);
          const opacity = THREE.MathUtils.smoothstep(entry.facing, 0.3, 0.52);
          entry.markerMaterials.forEach((material) => { material.opacity = opacity; });
          const leaderOpacity = THREE.MathUtils.smoothstep(entry.facing, 0.5, 0.68);
          entry.leaderMaterials.forEach((material) => { material.opacity = opacity * leaderOpacity; });
          entry.marker.visible = opacity > 0.01;
        }
      }
      if (globeBlockedZoomStartedAt) {
        const progress = Math.min(1, (now - globeBlockedZoomStartedAt) / BLOCKED_ZOOM_DURATION_MS);
        setGlobeCameraDistance(globeBlockedZoomOriginDistance * (1 - Math.sin(progress * Math.PI) * 0.025));
        if (progress >= 1) globeBlockedZoomStartedAt = 0;
      }
      if (globeTransitionStartedAt) {
        if (globeTransitionDirection === "in" && !cityEntryReady) {
          // Keep the veil fully covered until decoded geometry and interaction roots are ready.
          globeTransitionStartedAt = Math.max(globeTransitionStartedAt, now - GLOBE_TRANSITION_DURATION_MS * 0.55);
        }
        const progress = THREE.MathUtils.clamp(
          (now - globeTransitionStartedAt) / GLOBE_TRANSITION_DURATION_MS,
          0,
          1,
        );
        const approachProgress = THREE.MathUtils.clamp(progress / 0.58, 0, 1);
        const approachEase = 1 - Math.pow(1 - approachProgress, 3);
        if (globeTransitionDirection === "out" && !globeTransitionLanded) {
          const sanDiegoExit = globeTransitionCity === "san-diego";
          const zoomOutProgress = THREE.MathUtils.smoothstep(progress, 0, sanDiegoExit ? 0.42 : 0.3);
          camera.zoom = THREE.MathUtils.lerp(reverseTransitionStartZoom, reverseTransitionStartZoom * (sanDiegoExit ? 0.72 : 0.91), zoomOutProgress);
          camera.updateProjectionMatrix();
          updateCamera();
        }
        if (globeTransitionDirection === "in" && !globeTransitionLanded) {
          globe.quaternion.copy(globeTransitionStartQuaternion).slerp(globeTransitionTargetQuaternion, approachEase);
          globeCamera.position.lerpVectors(globeCameraStart, globeCameraEnd, approachEase);
          globeCamera.lookAt(0, 0, THREE.MathUtils.lerp(0, GLOBE_RADIUS, approachEase * 0.9));
        } else if (globeTransitionDirection === "out" && globeTransitionLanded) {
          const retreatProgress = THREE.MathUtils.smoothstep(progress, 0.56, 1);
          globeCamera.position.lerpVectors(globeCameraEnd, globeCameraStart, retreatProgress);
          globeCamera.lookAt(0, 0, THREE.MathUtils.lerp(GLOBE_RADIUS * 0.9, 0, retreatProgress));
        }
        const cloudOpacity = globeTransitionLanded
          ? 1 - THREE.MathUtils.smoothstep(progress, 0.6, 0.98)
          : globeTransitionDirection === "out"
            ? globeTransitionCity === "san-diego"
              ? THREE.MathUtils.smoothstep(progress, 0, 0.18)
              : THREE.MathUtils.smoothstep(progress, 0, 0.28)
            : THREE.MathUtils.smoothstep(progress, 0.08, 0.38);
        cloudVeil.style.opacity = cloudOpacity.toFixed(3);
        cloudVeil.style.setProperty("--cloud-travel", `${progress * 7}rem`);
        if (!globeTransitionLanded && progress >= 0.56) {
          globeTransitionLanded = true;
          if (globeTransitionDirection === "in") {
            switchStudyRef.current(globeTransitionCity, false);
            cameraTarget.copy(desiredCameraTarget);
            cameraAzimuth = desiredCameraAzimuth;
            cameraHeight = globeTransitionCity === "san-diego" ? desiredCameraHeight * 0.8 : desiredCameraHeight;
            cameraRadius = globeTransitionCity === "san-diego" ? desiredCameraRadius * 0.8 : desiredCameraRadius;
            camera.zoom = globeTransitionCity === "san-diego" ? desiredCameraZoom * 1.18 : desiredCameraZoom;
            camera.updateProjectionMatrix();
            updateCamera();
            cameraTransitioning = true;
          } else {
            globeHomeQuaternion.copy(globeTransitionTargetQuaternion);
            globe.quaternion.copy(globeHomeQuaternion);
            globeOrbitYaw = 0;
            globeOrbitPitch = 0;
            globeCamera.position.copy(globeCameraEnd);
            globeCamera.lookAt(0, 0, GLOBE_RADIUS * 0.9);
            switchStudyRef.current("globe", false);
          }
        }
        if (progress >= 1) {
          const completedDirection = globeTransitionDirection;
          globeTransitionStartedAt = 0;
          globeTransitionLanded = false;
          globeTransitionDirection = null;
          cloudVeil.style.opacity = "0";
          if (completedDirection === "out") setGlobeCameraDistance(GLOBE_START_CAMERA_DISTANCE);
        }
      }
      advancePendingNavigation();
      const landmarkShadowsChanged = animateLandmarks(isSanDiegoView(activeStudy) ? sanDiegoLandmarks : newYorkLandmarks, elapsed, interactionEase, renderer);
      if (isSanDiegoView(activeStudy) && landmarkShadowsChanged) sanDiegoSun.shadow.needsUpdate = true;
      if (cameraTransitioning) {
        cameraTarget.lerp(desiredCameraTarget, interactionEase);
        cameraAzimuth = THREE.MathUtils.lerp(cameraAzimuth, desiredCameraAzimuth, interactionEase);
        cameraHeight = THREE.MathUtils.lerp(cameraHeight, desiredCameraHeight, interactionEase);
        cameraRadius = THREE.MathUtils.lerp(cameraRadius, desiredCameraRadius, interactionEase);
        camera.zoom = THREE.MathUtils.lerp(camera.zoom, desiredCameraZoom, interactionEase);
        camera.updateProjectionMatrix();
        updateCamera();
        if (
          cameraTarget.distanceTo(desiredCameraTarget) < 0.05
          && Math.abs(cameraAzimuth - desiredCameraAzimuth) < 0.0005
          && Math.abs(cameraHeight - desiredCameraHeight) < 0.05
          && Math.abs(cameraRadius - desiredCameraRadius) < 0.05
          && Math.abs(camera.zoom - desiredCameraZoom) < 0.0005
        ) cameraTransitioning = false;
      }
      // A cancelled or failed neighborhood transfer uses the overview on the return trip too.
      if (showingManhattanOverviewForCloseup && !geographicNavigationWait && !cameraTransitioning) {
        showingManhattanOverviewForCloseup = false;
        showManhattanScenery(activeStudy);
      }
      mapAudio.update({
        view: activeStudy,
        selectedLandmark: clickableLandmarks.find((landmark) => landmark.selected)?.cameraViewId ?? null,
        experienceStarted: experienceStartedRef.current,
        cameraLocked,
        cameraTransitioning,
        globeTransitioning: globeTransitionStartedAt > 0,
      });
      reportSettledView(!cameraTransitioning && !globeTransitionStartedAt && !pendingAgentDestination
        && !geographicNavigationWait && isGeographicViewReady(activeStudy)
        ? clickableLandmarks.find((landmark) => landmark.selected)?.cameraViewId ?? activeStudy : null);
      if (blockedZoomStartedAt) {
        const progress = Math.min(1, (now - blockedZoomStartedAt) / BLOCKED_ZOOM_DURATION_MS);
        const pulse = Math.sin(progress * Math.PI);
        camera.zoom = blockedZoomOriginZoom * (1 + pulse * (BLOCKED_ZOOM_SCALE - 1));
        cameraTarget.copy(blockedZoomOrigin).lerp(blockedZoomFocus, pulse * 0.035);
        camera.updateProjectionMatrix();
        updateCamera();
        if (progress >= 1) {
          camera.zoom = blockedZoomOriginZoom;
          cameraTarget.copy(blockedZoomOrigin);
          camera.updateProjectionMatrix();
          updateCamera();
          blockedZoomStartedAt = 0;
        }
      }
      const sceneryView = showingManhattanOverviewForCloseup ? "manhattan" : activeStudy;
      if (!isSanDiegoView(activeStudy) && activeStudy !== "globe") {
        animateTravelers(skyTravelers, sceneryView, delta, elapsed);
        navigationArrowSpringComplete = animateNavigationArrow(
          navigationArrow,
          sceneryView,
          now,
          elapsed,
          navigationArrowSpringStartedAt,
          navigationArrowSpringComplete,
        );
        const markerTiming = animateDestinationMarkers(
          manhattanDestinationMarkers,
          now,
          elapsed,
          manhattanMarkerExitStartedAt,
          manhattanMarkerEnterStartedAt,
        );
        manhattanMarkerExitStartedAt = markerTiming.exitStartedAt;
        manhattanMarkerEnterStartedAt = markerTiming.enterStartedAt;
        ambientAnimations.forEach((animation) => animation.update(elapsed, now));
        animateArrivals(arrivingTiles, now, renderer);
      }
      animateNeighborhoodMarkers(
        neighborhoodBuildingMarkers,
        sceneryView,
        elapsed,
        cameraLocked,
        interactionEase,
        isSanDiegoView(activeStudy)
          ? 4 * (camera.top - camera.bottom) / (Math.max(1, renderer.domElement.clientHeight) * camera.zoom * Math.max(0.1, Math.abs(camera.matrixWorldInverse.elements[5])))
          : 4,
      );
      // Hidden city population needs no per-instance CPU or GPU updates.
      if (activeStudy === "torrey-highlands") {
        if (!Number.isFinite(sanDiegoRevealAt)) sanDiegoRevealAt = now;
        sanDiegoAnimations.forEach((animation) => animation.update(elapsed, now));
      }
      if (isSanDiegoView(activeStudy)) {
        constrainSanDiegoMarkers(camera, renderer.domElement.clientWidth, renderer.domElement.clientHeight,
          sanDiegoDistrictMarkers, activeStudy, neighborhoodBuildingMarkers.get("torrey-highlands"));
        sanDiegoSky?.update(delta, elapsed);
        sanDiegoSkyCamera.copy(camera);
        sanDiegoSkyCamera.near = 0.1;
        sanDiegoSkyCamera.far = Math.max(camera.far, 50000);
        sanDiegoSkyCamera.updateProjectionMatrix();
      }
      if (activeStudy === "torrey-pines") sanDiegoWaves?.update(reducedMotion ? 0 : elapsed, true);
      const renderStarted = performance.now();
      renderMapFrame(renderer, activeStudy, globeScene, globeCamera, isSanDiegoView(activeStudy) ? sanDiegoScene : scene, camera,
        isSanDiegoView(activeStudy) ? sanDiegoSkyScene : skyOverlayScene, isSanDiegoView(activeStudy) ? sanDiegoSkyCamera : camera);
      recordRenderCost(performance.now() - renderStarted);
      if (globeModelReady && !worldReadyReported && activeStudy === "globe") {
        worldReadyReported = true;
        onReadyRef.current?.();
      }
    }
    startAnimation();

    return () => {
      disposed = true;
      cityEntryGeneration += 1;
      manhattanLoader?.dispose();
      // San Diego owns isolated, fully caught requests; cancel these and late decoder results.
      sanDiegoAbortController.abort();
      sanDiegoModel?.lod.dispose();
      // Do not abort the shared browser fetch signal during React/HMR teardown.
      // Some response/body promises owned by the browser can reject outside
      // the explicit async chain and surface as an unhandled AbortError. Every
      // async scene branch checks `disposed` before mounting decoded results,
      // so letting in-flight requests settle is safe and keeps cleanup quiet.
      for (const resolve of visibilityWaiters) resolve();
      visibilityWaiters.clear();
      observer.disconnect();
      coarsePointerQuery.removeEventListener("change", applyQualityProfile);
      window.removeEventListener("resize", resize);
      viewportLifecycle.dispose();
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener(AGENT_COMMAND_EVENT, handleAgentCommand);
      inputController.dispose();
      window.removeEventListener("keydown", cancelPendingNavigation, { capture: true });
      sanDiegoSun.shadow.dispose();
      sun.shadow.dispose();
      disposeScenes(renderer, [scene, sanDiegoScene, sanDiegoSkyScene, globeScene, skyOverlayScene]);
      timer.dispose();
      mapAudio.dispose();
      cloudVeil.remove();
      switchStudyRef.current = () => undefined;
      freeCameraActionsRef.current = null;
    };
  }, []);

  return (
    <main className="washington-study">
      <div ref={mountRef} className="washington-study__viewport" />
      <AvatarCall currentView={currentView} experienceStarted={experienceStarted} />
      {showFreeCamera && (
        <aside className="san-diego-camera" aria-label="San Diego free camera controls">
          <strong>Free camera · temporary</strong>
          <p>Drag to orbit / tilt · Shift or right-drag to pan · Scroll to zoom</p>
          <p className="san-diego-camera__touch-help">Touch: one finger to orbit · two to pan / pinch</p>
          <div className="san-diego-camera__actions">
            <button type="button" onClick={() => freeCameraActionsRef.current?.reset()}>Reset view</button>
            <button type="button" onClick={() => void copyCameraView()}>Copy view</button>
          </div>
          <span role="status">{cameraCopyStatus}</span>
          {cameraCopyFallback && (
            <textarea aria-label="Camera view to copy" value={cameraCopyFallback} readOnly onFocus={(event) => event.currentTarget.select()} />
          )}
        </aside>
      )}
      {status && <div className="washington-study__loading">{status}</div>}
      {closeupLoadError && (
        <div className="washington-study__view-error" role="alert">{closeupLoadError}</div>
      )}
      <div className="washington-study__credit">
        <Link href="/blog">Blog</Link>
        <span aria-hidden="true"> · </span>
        <a href="https://sketchfab.com/3d-models/lowpoly-earth-5f6ea1111fda4cf6a7b36cf4ce200d1b" target="_blank" rel="noreferrer">
          Low Poly Planet Earth on Sketchfab
        </a>
        {" · "}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          {isSanDiegoView(currentView)
            ? "Map3D · © OpenStreetMap contributors"
            : "NYC Open Data · © OpenStreetMap contributors"}
        </a>
      </div>
    </main>
  );
}
