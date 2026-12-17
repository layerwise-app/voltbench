"""Voltbench classroom models. One unit = 10 mm, small devices enlarged on carriers."""
import bpy as b,sys,os,json
from math import *
from mathutils import Vector
d=sys.argv[-1]
O=b.ops.object
M=b.ops.mesh
pi2=pi/2
def finish(c,r=0):
 o=b.context.object
 mat=b.data.materials.get(c) or b.data.materials.new(c)
 o.data.materials.append(mat)
 o.name=c
 if r:
  mod=o.modifiers.new('Radius','BEVEL');mod.width=r;mod.segments=4;mod.harden_normals=True
  o.modifiers.new('Normals','WEIGHTED_NORMAL')
 return o
def box(c,x,y,z,w,h,t,r=.04):
 M.primitive_cube_add(size=1,location=(x,y,z));o=b.context.object;o.dimensions=(w,h,t);O.transform_apply(location=False,rotation=False,scale=True);return finish(c,r)
def disk(c,x,y,z,r,h,a=0,n=48):
 M.primitive_cylinder_add(vertices=n,radius=r,depth=h,location=(x,y,z),rotation=((pi2 if a==2 else 0),(pi2 if a==1 else 0),0));o=finish(c,min(.026,h*.2))
 for p in o.data.polygons:p.use_smooth=len(p.vertices)==4
 return o
def line(c,pts,r):
 cu=b.data.curves.new('strand','CURVE');cu.dimensions='3D';cu.bevel_depth=r;cu.bevel_resolution=2
 s=cu.splines.new('POLY');s.points.add(len(pts)-1)
 for p,v in zip(s.points,pts):p.co=(*v,1)
 o=b.data.objects.new(c,cu);b.context.collection.objects.link(o);b.context.view_layer.objects.active=o;finish(c)
def label(s,x,y,z,t,c='ivory',a=0):
 O.text_add(location=(x,y,z),rotation=(0,0,a));o=finish(c);o.data.body=s;o.data.align_x='CENTER';o.data.align_y='CENTER';o.data.size=t;o.data.offset=.004;o.data.resolution_u=3
def lathe(c,profile):
 vs=[];fs=[]
 for j,(z,r) in enumerate(profile):
  for i in range(64):
   vs.append((r*cos(i*pi/32),r*sin(i*pi/32),z))
   a=j*64+i;h=j*64+(i+1)%64
   if j:fs.append((a-64,h-64,h,a))
 me=b.data.meshes.new(c);me.from_pydata(vs,[],fs)
 for p in me.polygons:p.use_smooth=True
 o=b.data.objects.new(c,me);b.context.collection.objects.link(o);b.context.view_layer.objects.active=o;finish(c)
def screw(x,y,z,r=.15):
 disk('chrome',x,y,z,r,.09);box('black',x,y,z+.046,r*1.55,.035,.01,.004).rotation_euler.z=.56
def build(s):
 k=s['k'];m=s['m'];pins=s['pos']
 for i,(x,z,ny) in enumerate(pins):
  y=-ny
  if m=='board':
   box('teal',x,y,.31,.56,.53,.49);label(s['pins'][i].replace('̅','-'),x*.75,y,.207,.15)
  else:
   disk('black',x,y,z-.19,.277,.13);disk('gold',x,y,z-.1,.225,.18,0,12)
  disk('chrome',x,y,z,.178,.086);screw(x,y,z+.05,.136)
 if k in ['pack','aa']:
  w=3.48 if k=='pack' else 1.93
  box('black',0,0,.22,w,6.61,.44,.16)
  for a in [-1,1]:
   box('graphite',0,2.68*a,.69,w,.29,1.02,.09)
   box('graphite',a*(w/2-.08),0,.42,.16,5.7,.6)
  for x in ([0] if k=='aa' else [-.789,.789]):
   disk('chrome',x,0,1,.715,5.09,2)
   disk('sleeve',x,.5,1,.724,3.97,2)
   disk('copper',x,-1.99,1,.725,1.02,2)
   disk('gold',x,-1.42,1,.73,.065,2)
   disk('chrome',x,-2.54,1,.27,.15,2)
   label('VOLT',x,.12,1.729,.53,'ivory',pi2)
   label(('AA   1.5V' if k=='aa' else 'AA   1.2V'),x,1.45,1.73,.217,'ivory',pi2)
   label('+',x,-1.97,1.736,.59,'black')
   label('–',x,2.14,1.735,.48)
   if k=='aa':
    for j,c in enumerate(['zinc','separator','oxide']):disk('inside'+c,0,.05,.98,.24+j*.19,4.48-j*.4,2)
    disk('insidegold',0,0,1,.09,5,2)
 elif m=='bulb':
  box('cream',0,0,.265,4.15,3.12,.53,.24)
  box('ivory',0,0,.498,4.02,3,.13,.064)
  for a in [-1,1]:
   for y in [-1.14,1.14]:screw(a*1.68,y,.58,.106)
   box('gold',a*1.31,-.5,.58,1.04,.46,.05)
   disk('gold',a*1.67,-.5,.64,.31,.155)
  for z,r,h,c in [(.65,1.32,.22,'cream'),(.81,1.21,.19,'ivory'),(.99,1,.32,'cream'),(1.16,.98,.16,'ivory'),(1.29,.848,.18,'black'),(1.49,.765,.36,'brass'),(1.75,.68,.27,'chrome')]:disk(c,0,0,z,r,h)
  for i in range(4):disk('gold',0,0,1.38+i*.11,.795,.061)
  lathe('glass',[(1.8,.62),(1.97,.65),(2.06,.69),(2.19,.78),(2.42,1),(2.65,1.18),(2.84,1.29)]+[(3.37+1.38*sin(i*.05),1.38*cos(i*.05)) for i in range(-7,32)]+[(4.75,.001)])
  disk('stem',0,0,2.22,.206,1.13)
  for a in [-1,1]:
   line('support',[(a*.09,0,1.8),(a*.1,0,2.64),(a*.68,0,3.1),(a*.68,0,3.57)],.036)
  line('filament',[(-.68+1.36*i/240,.076*sin(i*pi/6),3.57-.14*sin(i*pi/240)+.076*cos(i*pi/6)) for i in range(241)],.032)
 elif m=='switch' or k=='spdt':
  box('black',0,0,.215,4.48,2.16,.43,.18)
  box('graphite',0,0,.48,3.03,2.14,.88,.145)
  box('silver',0,0,.92,2.94,2.04,.112,.054)
  box('black',0,0,1,2.46,1.22,.13,.064)
  box('slider',.51,0,1.285,1.05,1,.55,.08)
  for i in range(-3,4):box('slider',.51+.129*i,0,1.566,.075,.91,.066,.032)
  for a in [-1,1]:
   screw(a*1.24,.761,1,.105)
   label('ON' if a==1 else 'OFF',a*.82,-.786,.99,.287,'black')
  box('green',-.46,0,1.07,.18,.71,.02)
 elif m=='board':
  h=max(2.9,max(abs(p[2]) for p in pins)*2+.82)
  box('board',0,0,.16,4.4,h,.09)
  for x in [-1.96,1.96]:
   for y in [-1,1]:disk('gold',x,y*(h/2-.21),.12,.126,.24)
  box('black',0,0,.4,1.36,1.31,.37)
  for a in [-1,1]:
   for i in range(7):box('chrome',a*.758,.18*(i-3),.335,.29,.085,.24)
  if k!='display':label(s['name'].upper(),0,0,.595,.185)
  disk('green',-.91,h*.5-.3,.26,.099,.13)
  label('5V',-.58,h*.5-.31,.212,.15)
  label('VB   /   '+k.upper(),0,-h*.5+.3,.212,.16)
  if k in ['nand','not']:
   for x in ([-.52,.52] if k=='nand' else [0]):
    for y in [-.58,.58]:box('inside'+('p' if y>0 else 'n')+str(int(x>0)),x,y,.81,.72,.55,.3)
 elif k=='motor':
  disk('silver',0,0,1.13,1.19,2.16)
  disk('black',0,0,2.15,1.21,.25)
  disk('chrome',0,0,2.4,.21,.55)
  disk('fan',0,0,2.77,.39,.48)
  for i in range(5):
   a=i*2*pi/5;o=box('fan',cos(a)*.97,sin(a)*.97,2.75,1.44,.64,.18,.09);o.rotation_euler=(.32,0,a)
  for a in [-1,1]:
   box('insidemagnet',a*.92,0,1,.38,1.4,1.7)
   box('insidebrush',0,a*.43,1.95,.25,.55,.21)
   disk('insidecoil',0,a*.41,1,.39,1.29)
   disk('insidecomm',a*.125,0,1.88,.115,.34)
 elif k=='nine':
  box('sleeve',0,0,.91,2.65,4.43,1.77,.19);box('copper',0,1.67,.91,2.66,1,1.78,.16);label('9V',0,0,1.81,1)
 elif k=='probe':
  disk('black',0,0,.29,.29,3.5,2);disk('tip',0,1.46,.29,.31,.25,2)
 elif m in ['volt','dmm'] or k in ['wave','supply']:
  box('yellow' if k=='dmm' else 'graphite',0,0,.51,3.65,4.6,.99,.24)
  box('black',0,0,1,3.22,3.9,.22,.1)
  box('ivory',0,.92,1.12,2.97,1.5,.09)
  if m=='volt':
   for i in range(-10,11):box('black',i*.126,1.44,1.17,.02,.23 if i%5==0 else .109,.012)
   label('V' if k=='volt' else 'A',0,.78,1.18,.48,'black')
  else:
   disk('graphite',0,-.8,1.24,.79,.27);box('dial',0,-.8,1.45,.32,1.29,.3)
   label('V     A     Ω' if k=='dmm' else k.upper(),0,0,1.19,.21)
 else:
  for a in [-1,1]:line('silver',[(1.58*a,0,.32),(1.24*a,0,.32),(1.12*a,0,.55),(0,0,.55)],.063)
  if k=='resistor':
   disk('tan',0,0,.56,.31,1.74,1)
   for a in [-1,1]:disk('tan',a*.675,0,.56,.369,.42,1)
   for i,x in enumerate([-.68,-.31,0,.68]):disk('band'+str(i),x,0,.56,.378 if abs(x)>.5 else .322,.125,1)
  elif m=='led':
   disk('lens',0,0,.74,.694,.19);lathe('lens',[(.74,.604)]+[(1.53+.61*sin(i*pi/40),.61*cos(i*pi/40)) for i in range(21)])
  elif k in ['diode','zener'] or m=='fuse':
   disk('glass' if m=='fuse' else 'black' if k=='diode' else 'amber',0,0,.55,.36,2,1)
   disk('silver',.75,0,.55,.37,.25,1)
   if m=='fuse':disk('silver',-.75,0,.55,.37,.4,1)
   else:
    for a in [-1,1]:disk('insidep' if a<0 else 'insiden',a*.5,0,.55,.32,.97,1)
    disk('insidegap',0,0,.55,.334,.39,1)
  elif m=='npn':
   box('black',0,0,1.19,1.48,1,1.52,.23);label('2N3904' if k=='npn' else '2N3906',0,0,1.96,.286)
   for a in [-1,0,1]:
    disk('silver',a*.52,0,.45,.05,.7);box('insiden' if a else 'insidep',a*.42,0,1.26,.65 if a else .16,.97,1.25)
  else:
   disk('blue' if k=='cap' else 'amber' if k=='ceramic' else 'silver',0,0,1 if k=='cap' else .54,.78,2 if k=='cap' else .69)
   if k=='cap':
    disk('chrome',0,0,2,.71,.08);box('ivory',.76,0,1,.06,.29,1.92);label('−',.48,0,2.06,.35,'black')
   else:
    disk('red' if k=='push' else 'tan' if k=='ldr' else 'black',0,0,1,.63,.43)
    if k=='ldr':line('copper',[(x,.131*i,1.23) for i in range(-3,4) for x in [-.4*(-1)**i,.4*(-1)**i]],.037)
    else:box('dial',0,.33,1.23,.07,.47,.05)
for s in json.load(open(os.path.join(d,'list.json'))):
 O.select_all(action='SELECT');O.delete(use_global=True)
 build(s)
 O.select_all(action='SELECT');O.convert(target='MESH')
 groups={}
 for o in list(b.context.scene.objects):groups.setdefault(o.data.materials[0].name,[]).append(o)
 for c,objects in groups.items():
  O.select_all(action='DESELECT')
  for o in objects:o.select_set(True)
  b.context.view_layer.objects.active=objects[0]
  if len(objects)>1:O.join()
  O.transform_apply(location=True,rotation=True,scale=True)
 b.ops.export_scene.gltf(filepath=os.path.join(d,s['k']+'.glb'),export_format='GLB',export_yup=True)
