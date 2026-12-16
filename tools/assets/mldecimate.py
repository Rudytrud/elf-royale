"""Texture-preserving quadric decimation (MeshLab via pymeshlab) for Blender mesh objects.
Blender's collapse decimator stalls on some generated (TRELLIS) meshes; this one does not.
Import from Blender-side scripts: from mldecimate import ml_decimate_object"""
import numpy as np, bpy

def _arrays(ob):
    me = ob.data; me.calc_loop_triangles()
    nv = len(me.vertices); co = np.zeros(nv * 3); me.vertices.foreach_get('co', co)
    tris = me.loop_triangles; nt = len(tris)
    tv = np.zeros(nt * 3, np.int32); tris.foreach_get('vertices', tv)
    tl = np.zeros(nt * 3, np.int32); tris.foreach_get('loops', tl)
    uv = np.zeros(len(me.loops) * 2); me.uv_layers.active.data.foreach_get('uv', uv)
    return co.reshape(-1, 3), tv.reshape(-1, 3), uv.reshape(-1, 2)[tl]

def ml_decimate_arrays(V, F, WUV, target):
    import pymeshlab
    # split vertices at UV seams so every vertex has one UV, then let MeshLab rebuild wedge coords
    key = np.c_[F.reshape(-1), np.round(WUV * 65536).astype(np.int64)]
    uniq, inv = np.unique(key, axis=0, return_inverse=True)
    V2 = V[uniq[:, 0]]; UV2 = uniq[:, 1:3] / 65536.0
    F2 = inv.reshape(-1, 3).astype(np.int32)
    m = pymeshlab.Mesh(vertex_matrix=np.ascontiguousarray(V2, dtype=np.float64), face_matrix=np.ascontiguousarray(F2), v_tex_coords_matrix=np.ascontiguousarray(UV2, dtype=np.float64))
    ms = pymeshlab.MeshSet(); ms.add_mesh(m)
    ms.compute_texcoord_transfer_vertex_to_wedge()
    ms.meshing_decimation_quadric_edge_collapse_with_texture(targetfacenum=int(target), qualitythr=0.4, extratcoordw=1.0, preserveboundary=True, boundaryweight=2.0, preservenormal=True, optimalplacement=True, planarquadric=True)
    out = ms.current_mesh()
    return out.vertex_matrix(), out.face_matrix(), out.wedge_tex_coord_matrix().reshape(-1, 2)

def build_mesh(name, V, F, WUV, materials):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in V], [], [tuple(f) for f in F])
    uvl = me.uv_layers.new(name='UVMap')
    uvl.data.foreach_set('uv', WUV[:len(me.loops)].ravel())
    for m in materials: me.materials.append(m)
    me.update()
    return me

def ml_decimate_object(ob, target, name=None):
    """Return a new mesh datablock: ob's mesh decimated to ~target triangles, UVs and material kept."""
    V, F, WUV = _arrays(ob)
    if len(F) <= target * 1.03: return None
    V2, F2, W2 = ml_decimate_arrays(V, F, WUV, target)
    return build_mesh(name or (ob.data.name + '_dec'), V2, F2, W2, list(ob.data.materials))
