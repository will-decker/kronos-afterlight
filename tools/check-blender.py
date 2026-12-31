"""Read the native animated GLB in a fresh background Blender.

Compare local translation and rotation against every exported sample. Save
only a JSON report. This does not require the Blender connector or a .blend.
"""

import hashlib
import json
import math
from pathlib import Path
import struct

import bpy


ROOT = Path(__file__).resolve().parents[1]
FILE = ROOT / "masters" / "KRONOS - Mechanism.glb"
REPORT = ROOT / ".studio" / "qa" / "blender.json"


def read_animation():
    data = FILE.read_bytes()
    assert data[:4] == b"glTF"
    size = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20:20 + size])
    payload = memoryview(data)[28 + size:]

    def values(idx):
        entry = gltf["accessors"][idx]
        assert entry["componentType"] == 5126
        chunk = gltf["bufferViews"][entry["bufferView"]]
        start = chunk.get("byteOffset", 0) + entry.get("byteOffset", 0)
        size = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[entry["type"]]
        stride = chunk.get("byteStride", size * 4)
        return [struct.unpack_from("<" + "f" * size, payload, start + j * stride)
                for j in range(entry["count"])]

    action = gltf["animations"][0]
    channels = []
    for ch in action["channels"]:
        sampler = action["samplers"][ch["sampler"]]
        target = ch["target"]
        times = values(sampler["input"])
        assert len(times) == 961
        assert all(abs(t[0] * 60 - j) < .001 for j, t in enumerate(times))
        name = gltf["nodes"][target["node"]]["name"]
        channels.append((name, target["path"], values(sampler["output"])))
    return gltf, channels, hashlib.sha256(data).hexdigest()


def sockets(obj):
    material = obj.active_material
    nodes = material.node_tree.nodes
    shader = next(node for node in nodes if node.type == "BSDF_PRINCIPLED")
    return {
        "ior": round(shader.inputs["IOR"].default_value, 6),
        "transmission": round(shader.inputs["Transmission Weight"].default_value, 6),
        "coat": round(shader.inputs["Coat Weight"].default_value, 6),
        "volumeAbsorption": any(
            n.type == "VOLUME_ABSORPTION" and n.outputs[0].is_linked for n in nodes
        ),
    }


def measure():
    if not bpy.app.background or bpy.data.filepath:
        raise RuntimeError("Run in a fresh background Blender with factory settings")
    gltf, channels, digest = read_animation()
    # Import to a separate scene. No editing or saving an existing project.
    scene = bpy.data.scenes.new("KRONOS verification")
    bpy.context.window.scene = scene
    scene.render.fps = 60
    scene.render.fps_base = 1
    scene.frame_start = 0
    scene.frame_end = 960
    assert "FINISHED" in bpy.ops.import_scene.gltf(filepath=str(FILE))
    assert len(channels) == 21
    meshes = [obj for obj in scene.objects if obj.type == "MESH"]
    names = {obj.name for obj in scene.objects}
    assert all(n["name"] in names for n in gltf["nodes"])
    triangles = sum(len(obj.data.loop_triangles) for obj in meshes)
    count = len({slot.material.name for obj in meshes for slot in obj.material_slots})
    glass = [sockets(scene.objects[f"Optical element {i}"]) for i in range(1, 8)]
    marker = sockets(scene.objects["Registration mark"])
    labels = [tuple(img.size) for img in bpy.data.images if img.size[0] > 0]
    print("Imported", len(meshes), "mesh instances,", triangles, "triangles,", count, "materials")
    # Blender uses Z up and glTF uses Y up. Compare each local transform
    # in the imported basis. Account for quaternion sign and roundoff.
    worst_mm = 0
    worst_degrees = 0
    for frame in range(961):
        scene.frame_set(frame)
        for name, path, samples in channels:
            obj = scene.objects[name]
            raw = samples[frame]
            x, y, z = raw[:3]
            matrix = obj.matrix_local
            if path == "translation":
                parent = obj.parent.matrix_world.to_scale() if obj.parent else (1, 1, 1)
                delta = [a - b for a, b in zip(matrix.translation, (x, -z, y))]
                mm = 1000 * math.hypot(*(d * s for d, s in zip(delta, parent)))
                worst_mm = max(worst_mm, mm)
            else:
                assert path == "rotation"
                q = tuple(matrix.to_quaternion())
                r = (raw[3], x, -z, y)
                cos_half = abs(sum(a * b for a, b in zip(q, r))) / (math.hypot(*q) * math.hypot(*r))
                deg = math.degrees(2 * math.acos(min(1, cos_half)))
                worst_degrees = max(worst_degrees, deg)
    report = {
        "blender": bpy.app.version_string,
        "glb": FILE.name,
        "sha256": digest,
        "bytes": FILE.stat().st_size,
        "action": gltf["animations"][0]["name"],
        "sampleRate": 60,
        "durationSeconds": 16,
        "sampledFrames": 961,
        "channels": len(channels),
        "meshInstances": len(meshes),
        "trianglesWithInstances": triangles,
        "materials": count,
        "glass": glass,
        "indexCoatWeight": marker["coat"],
        "textureSizes": labels,
        "worstPositionErrorMM": round(worst_mm, 9),
        "worstRotationErrorDegrees": round(worst_degrees, 8),
    }
    print(json.dumps(report))
    REPORT.parent.mkdir(exist_ok=True, parents=True)
    REPORT.write_text(json.dumps(report, indent=2) + "\n")
    assert len(meshes) == 24 and triangles == 859040 and count == 13
    assert (6144, 200) in labels
    assert worst_mm < .01 and worst_degrees < .01
    for i, item in enumerate(glass):
        mesh = gltf["nodes"][17 + i]["mesh"]
        mat = gltf["meshes"][mesh]["primitives"][0]["material"]
        ior = gltf["materials"][mat]["extensions"]["KHR_materials_ior"]["ior"]
        assert abs(item["ior"] - ior) < 1e-4 and item["transmission"] == 1
    assert abs(marker["coat"] - .55) < 1e-4


if __name__ == "__main__":
    measure()
