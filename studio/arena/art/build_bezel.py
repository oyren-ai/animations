# SPDX-License-Identifier: CC0-1.0
"""Build the wire arena bezel and photograph it from above with Blender Cycles.

blender -b --factory-startup --python-exit-code 1 --python studio/arena/art/build_bezel.py
Add -- --save-blend to also save the editable scene under out/blender/.
"""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
SIZE = 1024
WORLD_WIDTH = 10.0
INNER_RADIUS = 4.3
ANGLES = 256
FULL_TURN = math.tau

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = "Wire cup • instrument deck"
scene.render.engine = "CYCLES"
scene.cycles.samples = 24
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 4
scene.render.resolution_x = scene.render.resolution_y = SIZE
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"
scene.render.image_settings.color_depth = "8"
scene.view_settings.view_transform = "AgX"

world = bpy.data.worlds.new("Petrol studio")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (.25, .36, .43, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = .35
scene.world = world


def material(name, rgb, metal=0, rough=.4, emission=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Roughness"].default_value = rough
    if emission:
        shader.inputs["Emission Color"].default_value = (*rgb, 1)
        shader.inputs["Emission Strength"].default_value = emission
    return mat


carbon = material("Ground carbon steel", (.018,.032,.036), .70, .35)
enamel = material("Midnight petrol enamel", (.023,.067,.069), .71, .27)
titanium = material("Machined dark titanium", (.13,.19,.196), .90, .29)
edge = material("Diamond-cut edge", (.26,.34,.33), .91, .20)
bronze = material("Brushed bronze", (.35,.19,.079), .78, .31)
slot = material("Blackened recess", (.004,.008,.009), .20, .46)
field = material("Matte optical bed", (.0048,.0105,.0145), .04, .91, .24)
teal = material("Inlaid aqua enamel", (.08,.37,.34), .46, .26)
amber = material("Amber orientation marks", (.63,.34,.105), .58, .29)


def finish(obj, mat, name, bevel=0):
    obj.name = name
    obj.data.materials.append(mat)
    if bevel:
        mod = obj.modifiers.new("CNC edge radius", "BEVEL")
        mod.width = bevel
        mod.segments = 3
        normals = obj.modifiers.new("Face-weighted normals", "WEIGHTED_NORMAL")
        normals.keep_sharp = True
    return obj


def block(name, loc, size, mat, bevel=0, angle=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    obj = bpy.context.object
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.rotation_euler.z = angle
    return finish(obj, mat, name, bevel)


def disk(name, loc, radius, height, mat, sides=96, bevel=0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=radius, depth=height, location=loc)
    return finish(bpy.context.object, mat, name, bevel)


def lathe(name, section, mat):
    """Rotate a radius-height cross section around the optical axis."""
    vertices, faces = [], []
    for i in range(ANGLES):
        a = FULL_TURN*i/ANGLES
        vertices.extend((r*math.cos(a),r*math.sin(a),z) for r,z in section)
    n = len(section)
    for i in range(ANGLES):
        j = (i+1) % ANGLES
        for k in range(n-1):
            faces.append((i*n+k,i*n+k+1,j*n+k+1,j*n+k))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    finish(obj, mat, name)
    return obj


def band(name, inner, outer, z, mat, drop=.012):
    return lathe(name, [(inner,z-drop),(inner+.008,z),(outer-.008,z),(outer,z-drop)], mat)


def polar(radius, angle):
    return radius*math.cos(angle), radius*math.sin(angle)


# These wide surfaces and stacked sections form a real recessed chamber.
block("Instrument chassis", (0,0,-.29), (10.8,10.8,.46), carbon,.16)
block("Face plate", (0,0,-.067), (10.45,10.45,.16), enamel,.13)
disk("Clear optical field", (0,0,.060), INNER_RADIUS+.04,.082,field,256)
lathe("Inner wall / bright bevel",[(4.295,.095),(4.30,.116),(4.327,.159),(4.347,.167),(4.356,.143)],edge)
band("Gasket",4.347,4.397,.148,slot)
lathe("Turned collar",[(4.39,.118),(4.403,.175),(4.436,.204),(4.710,.204),(4.747,.184),(4.79,.104)],titanium)
band("Inner witness line",4.413,4.435,.193,bronze)
for r in (4.476,4.706):
    band("Turning groove",r,r+.015,.206,slot,.004)
band("Outer sealing ring",4.77,4.82,.087,slot)
band("Bezel shoulder",4.82,4.89,.070,edge)
band("Outer reveal",4.912,4.932,.030,carbon)

# Radial pockets are slightly inset in each raised metal lug. Major indices are enamel.
for i in range(64):
    a = FULL_TURN*i/64
    major = i%8 == 0
    x,y = polar(4.598,a)
    block("Milled pocket", (x,y,.209), (.17 if major else .12,.073,.016),slot,.008,a)
    xx,yy = polar(4.602,a)
    block("Pocket floor", (xx,yy,.215), (.132 if major else .081,.026,.008),
          amber if major else carbon,.002,a)
    if major:
        xx,yy = polar(4.501,a)
        block("Index inlay",(xx,yy,.209),(.061,.023,.012),teal,.004,a)

# Recessed socket-head corner fasteners and vibration-isolation bores.
for sx in (-1,1):
    for sy in (-1,1):
        x,y = sx*4.53,sy*4.53
        disk("Countersunk bore",(x,y,.028),.187,.05,slot,64,.013)
        disk("Exposed fastener",(x,y,.06),.135,.07,titanium,48,.018)
        socket=disk("Hex socket",(x,y,.097),.073,.008,slot,6,.003)
        socket.rotation_euler.z = math.radians(13*sx*sy)
        for j in (0,1,2):
            xx,yy = sx*(4.52-j*.115),sy*4.15
            block("Deck vent",(xx,yy,.021),(.054,.27,.016),slot,.009,-sx*sy*.53)


def softbox(name, pos, power, tint, width, height):
    light = bpy.data.lights.new(name, "AREA")
    light.energy, light.color = power,tint
    light.shape = "RECTANGLE"
    light.size, light.size_y = width,height
    obj = bpy.data.objects.new(name,light)
    scene.collection.objects.link(obj)
    obj.location = pos
    obj.rotation_euler = (Vector((0,0,0))-obj.location).to_track_quat("-Z","Y").to_euler()


softbox("Warm leading strip",(-4.8,4.5,6.0),560,(1,.72,.46),5.5,1.6)
softbox("Cool edge strip",(5.8,-2.2,6.0),470,(.30,.75,.84),6.5,2.0)
softbox("Broad soft fill",(-1,-3,7.0),260,(.68,.76,.83),8,6)
camera = bpy.data.cameras.new("Top-down orthographic")
camera.type, camera.ortho_scale = "ORTHO",WORLD_WIDTH
obj = bpy.data.objects.new(camera.name,camera)
scene.collection.objects.link(obj)
obj.location = (0,0,11)
obj.rotation_euler = (0,0,0)
scene.camera = obj
scene["center"] = [SIZE/2,SIZE/2]
scene["playfield_radius_fraction"] = INNER_RADIUS/WORLD_WIDTH

for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == "VIEW_3D":
            area.spaces.active.region_3d.view_perspective = "CAMERA"
            area.spaces.active.overlay.show_overlays = False

if "--save-blend" in sys.argv:
    project = ROOT/"out"/"blender"/"wire-arena.blend"
    project.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(project))

scene.render.filepath = str(HERE/"bezel.png")
bpy.ops.render.render(write_still=True)
