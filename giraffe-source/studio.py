"""Blender offline QA viewer and UV authoring. Run with
blender -b -t 3 --factory-startup --python studio.py -- uv profile portrait
"""
from pathlib import Path
import math
import sys
import os
import numpy as np
import bpy
import mathutils

ROOT = Path(__file__).parent.resolve()
OUT = ROOT / 'work'
sys.path.insert(0,str(ROOT))
from topology import shoulder
args = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
for ob in list(bpy.context.scene.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=6
scene.cycles.max_bounces=2
scene.cycles.use_denoising=False
scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGB'
scene.view_settings.view_transform='Standard'
scene.view_settings.look='None'
scene.world.use_nodes=True
world=scene.world.node_tree
world.nodes['Background'].inputs['Color'].default_value=(.82,.81,.76,1)
world.nodes['Background'].inputs['Strength'].default_value=.82
bpy.ops.object.light_add(type='SUN',location=(1,-2,6))
sun=bpy.context.object
sun.rotation_euler=mathutils.Vector((1.1,1,-1.7)).to_track_quat('-Z','Y').to_euler()
sun.data.energy=2.8
sun.data.angle=math.radians(25)
sun.data.color=(1,.904,.78)
bpy.ops.object.camera_add(location=(0,-6,2.4))
camera=bpy.context.object
camera.data.type='ORTHO'
camera.data.clip_start=.01
scene.camera=camera

def material(name,color=(.62,.45,.28,1.),filename=None):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    sh=m.node_tree.nodes.get('Principled BSDF')
    sh.inputs['Base Color'].default_value=color
    sh.inputs['Roughness'].default_value=.79
    if filename:
        im=m.node_tree.nodes.new('ShaderNodeTexImage')
        im.image=bpy.data.images.load(str(filename))
        m.node_tree.links.new(im.outputs['Color'],sh.inputs['Base Color'])
    return m

def addmesh(name,p,f,m,n=None,uv=None):
    me=bpy.data.meshes.new(name)
    q=p[:,[0,2,1]]*[1,-1,1]
    me.from_pydata(q.tolist(),[],f.tolist())
    me.update()
    me.polygons.foreach_set('use_smooth', np.ones(len(f),bool))
    if n is not None:
        me.normals_split_custom_set_from_vertices((n[:,[0,2,1]]*[1,-1,1]).tolist())
    if uv is not None:
        layer=me.uv_layers.new(name='UVMap')
        layer.data.foreach_set('uv',np.asarray(uv[f.ravel()],'f').ravel())
    obj=bpy.data.objects.new(name,me)
    scene.collection.objects.link(obj)
    obj.data.materials.append(m)
    return obj

def author_uv(obj,p,n,f,name,bounds):
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active=obj
    obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(63),island_margin=.005,area_weight=.12,
                             correct_aspect=False,scale_to_bounds=True)
    if 'pack' in args:
        bpy.ops.uv.select_all(action='SELECT')
        bpy.ops.uv.pack_islands(rotate=True, rotate_method='ANY', margin_method='FRACTION', margin=.00315 if name=='body' else .0045, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    me=obj.data
    coords=np.empty((len(me.loops),2),'f')
    me.uv_layers.active.data.foreach_get('uv',coords.ravel())
    assert np.isfinite(coords).all()
    # Split vertices only at UV seams; keep shared smooth normals.
    original=np.empty(len(me.loops),np.int32)
    me.loops.foreach_get('vertex_index',original)
    combo=np.column_stack([original,np.rint(coords*3e6)])
    _, idx, inverse=np.unique(combo,return_index=True,return_inverse=True,axis=0)
    k=original[idx]
    uv=coords[idx]
    # Store separate atlases, both 1:1, unfragmented mipmaps.
    uv=.006+.988*uv
    face=inverse.reshape(-1,3)
    print(name,len(p),'verts; UV split',len(k),'index count',len(face)*3,flush=True)
    np.savez(OUT/f'{name}-uv.npz',p=p[k],n=n[k],uv=uv,f=face.astype('i'))
    me.uv_layers.active.data.foreach_set('uv',np.asarray(uv[face.ravel()],'f').ravel())
    obj.select_set(False)

surfaces=[('body',(0.,0.,0.),2048),('head',(-1.28,4.474,0.),1024)]
if 'herd' in args:surfaces=[('bodyHerd',(0.,0.,0.),512),('headHerd',(-1.28,4.474,0.),256)]
if 'glove' in args:surfaces=[('glove',(0.,0.,0.),1024)]
for name,pos,dim in surfaces:
    if 'lite' in args:
        name+='Lite'
        dim//=2
    path=OUT/f'{name}-uv.npz'
    if 'uv' in args or not path.exists():
        path=OUT/f'{name}.npz'
    npz=np.load(path)
    p,n,f=npz['p'],npz['n'],npz['f']
    if name in ('body','bodyLite') and 'uv' not in npz:
        p,n,f=shoulder(p,n,f,name.endswith('Lite'))
    picture=ROOT.parent/'dist'/'assets'/'giraffe'/f'{name}.webp'
    filename=picture if ('coat' in args and picture.exists()) else None
    mat=material(name,filename=filename)
    obj=addmesh(name,p+np.asarray(pos),f,mat,n,npz['uv'] if 'uv' in npz else None)
    if 'uv' in args:
        author_uv(obj,p,n,f,name,dim)

def render(name,target,offset,scale,w,h):
    camera.location=np.asarray(target)+np.asarray(offset)
    camera.rotation_euler=(mathutils.Vector(target)-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.ortho_scale=scale
    scene.render.resolution_x=w
    scene.render.resolution_y=h
    scene.render.filepath=str(OUT/f'{name}.png')
    bpy.ops.render.render(write_still=True)

if 'profile' in args: render('profile',(-.32,0,2.485),(0,-8,.04),5.25,700,980)
if 'quarter' in args: render('quarter',(-.31,0,2.38),(-4,-6,-.6),5.2,700,980)
if 'front' in args: render('front',(-.5,0,2.45),(-6,0,-.8),5.6,420,980)
if 'portrait' in args: render('portrait',(-1.46,0,4.52),(-.75,-1.55,-.16),1.11,1000,800)
if 'head' in args: render('head',(-1.50,0,4.506),(0,-1.8,0),1.02,1000,850)
if 'face' in args: render('face',(-1.48,0,4.486),(-2.2,0,-.46),.92,710,900)
if 'palm' in args:
    render('palm',(.006,0,.072),(-.01,-.4,.01),.255,790,1030)
    render('palm3q',(.006,0,.072),(-.12,-.26,-.31),.225,840,840)
    render('palmSide',(.006,0,.072),(-.21,-.03,.024),.267,640,910)

