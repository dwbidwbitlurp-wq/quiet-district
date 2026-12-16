"""Offline isolated portrait tests of meshes exported by pose.mjs."""
from pathlib import Path
import numpy as np
import bpy
import mathutils
import json
import sys
import math

ROOT=Path(__file__).parent.resolve()
OUT=ROOT/'work'
args=sys.argv[sys.argv.index('--')+1:]
v=mathutils.Vector
for ob in list(bpy.context.scene.objects):
    bpy.data.objects.remove(ob,do_unlink=True)
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=6 if 'fast' in args else 12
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
world.nodes['Background'].inputs['Strength'].default_value=.79
bpy.ops.object.light_add(type='SUN',location=(1,-2,6))
sun=bpy.context.object
sun.rotation_euler=v((1.1,1,-1.7)).to_track_quat('-Z','Y').to_euler()
sun.data.energy=2.8
sun.data.angle=math.radians(25)
sun.data.color=(1,.904,.78)
bpy.ops.object.camera_add(location=(0,-6,2.4))
camera=bpy.context.object
camera.data.type='ORTHO'
camera.data.clip_start=.01
scene.camera=camera
def coords(p):
    return v((p[0],-p[2],p[1]))
def convert(a):
    p=np.asarray(a).reshape(-1,3)
    return p[:,[0,2,1]]*[1,-1,1]
def add(obj):
    me=bpy.data.meshes.new(obj['name'])
    idx=np.asarray(obj['idx'])
    me.from_pydata(convert(obj['p']).tolist(),[],idx.reshape(-1,3).tolist())
    me.update()
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons),bool))
    me.normals_split_custom_set_from_vertices(convert(obj['n']).tolist())
    ob=bpy.data.objects.new(obj['name'],me)
    scene.collection.objects.link(ob)
    mat=bpy.data.materials.new(name=obj['name'])
    mat.use_nodes=True
    shader=mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Roughness'].default_value=obj.get('roughness',.4)
    if 'skin' in obj:
        filename=ROOT.parent/'dist'/'assets'/'giraffe'/(obj['skin']+'.webp')
        node=mat.node_tree.nodes.new('ShaderNodeTexImage')
        node.image=bpy.data.images.load(str(filename),check_existing=True)
        layer=me.uv_layers.new(name='UVMap')
        uv=np.asarray(obj['uv'],'f').reshape(-1,2)
        layer.data.foreach_set('uv',uv[idx].ravel())
    else:
        attr=me.color_attributes.new(name='Tint',type='FLOAT_COLOR',domain='POINT')
        rgb=np.asarray(obj['rgb'],'f').reshape(-1,3)
        rgba=np.column_stack([rgb,np.ones(len(rgb),'f')])
        attr.data.foreach_set('color',rgba.ravel())
        node=mat.node_tree.nodes.new('ShaderNodeVertexColor')
        node.layer_name='Tint'
    mat.node_tree.links.new(node.outputs['Color'],shader.inputs['Base Color'])
    if obj.get('unlit'):
        mat.node_tree.links.new(node.outputs['Color'],shader.inputs['Emission Color'])
        shader.inputs['Emission Strength'].default_value=.24
    ob.data.materials.append(mat)
    return ob

def render(name,target,offset,scale,w,h,perspective=False):
    pos=target+offset
    camera.location=pos
    camera.rotation_euler=(target-pos).to_track_quat('-Z','Y').to_euler()
    camera.data.type='PERSP' if perspective else 'ORTHO'
    camera.data.ortho_scale=scale
    if perspective:camera.data.lens=18/math.tan(math.radians(scale*.5))
    scene.render.resolution_x=w
    scene.render.resolution_y=h
    scene.render.filepath=str(OUT/f'{name}.png')
    bpy.ops.render.render(write_still=True)

for name in args:
    if name in ['fast','full','close','walker','left','right']:continue
    data=json.loads((OUT/(name+'.json')).read_text())
    actors=[add(m) for m in data['meshes']]
    eye=coords(data['eye'])
    origin=coords(data['camera'])
    muzzle=coords(data['muzzle'])
    if 'full' in args:
        render(name+'-all',v((-.45,-.58,2.47)),v((0,-8,-.4)),5.33,920,990)
    if 'close' in args:
        target=eye*.8+muzzle*.2
        offset=origin-target
        offset.z=offset.z*.28
        render(name+'-close',target,offset,1.22,1000,790)
    if 'walker' in args:
        target=eye*.69+v((-.3,0,1.72))*.31
        render(name+'-fp',target,origin-target,76,1080,728,True)
    if 'left' in args:
        render(name+'-left',v((-.61,-.3,2.41)),v((-7,-.6,.01)),5.4,880,940)
    if 'right' in args:
        render(name+'-right',v((-.61,-.3,2.41)),v((5,-.4,.05)),5.4,880,940)
    for ob in actors:bpy.data.objects.remove(ob,do_unlink=True)

