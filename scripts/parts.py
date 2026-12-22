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
def lathe(c,profile,x=0,y=0):
 vs=[];fs=[]
 for j,(z,r) in enumerate(profile):
  for i in range(64):
   vs.append((x+r*cos(i*pi/32),y+r*sin(i*pi/32),z))
   a=j*64+i;h=j*64+(i+1)%64
   if j:fs.append((a-64,h-64,h,a))
 me=b.data.meshes.new(c);me.from_pydata(vs,[],fs)
 for p in me.polygons:p.use_smooth=True
 o=b.data.objects.new(c,me);b.context.collection.objects.link(o);b.context.view_layer.objects.active=o;finish(c)
def screw(x,y,z,r=.15):
 disk('chrome',x,y,z,r,.09);box('black',x,y,z+.046,r*1.55,.035,.01,.004).rotation_euler.z=.56
# Teaching-board parts. Silkscreen, readouts and labels are drawn at run time.
def led(c,x,y,b):
 disk('black',x,y,b+.02,.21,.05)
 lathe(c,[(b+.03,.165),(b+.12,.165)]+[(b+.12+.14*sin(i*pi/20),.165*cos(i*pi/20)) for i in range(11)],x,y)
def knob(c,x,y,b,r):
 disk('black',x,y,b+.04,r*1.2,.08,0,48)
 for i in range(24):
  a=i*pi/12;o=box('knob_'+c,x+cos(a)*r*.97,y+sin(a)*r*.97,b+.22,.07,.05,.3,.01);o.rotation_euler.z=a
 disk('knob_'+c,x,y,b+.22,r*.96,.32,0,48)
 disk('knobcap_'+c,x,y,b+.395,r*.8,.04,0,48)
 box('knobmark_'+c,x,y+r*.48,b+.42,.075,r*.62,.012,.004)
def term(x,y,side,b):
 box('term',x,y,b+.28,.74,.74,.56,.07)
 box('black',x+side*.372,y,b+.24,.012,.4,.28,.004)
 screw(x,y,b+.6,.25)
def post(c,x,y,b):
 disk('black',x,y,b+.04,.32,.08,0,6)
 disk(c,x,y,b+.16,.25,.16,0,32)
 disk(c,x,y,b+.3,.21,.14,0,32)
 disk('gold',x,y,b+.3,.07,.17,0,16)
def build(s):
 k=s['k'];m=s['m'];pins=s['pos'];L=s.get('lay')
 if L and m=='board':
  W,H,b=L['w'],L['h'],.26
  box('mask',0,0,b-.05,W,H,.1,.05)
  for sx in [-1,1]:
   for sy in [-1,1]:
    disk('brass',sx*(W/2-.3),sy*(H/2-.3),.06,.13,.12)
    disk('chrome',sx*(W/2-.3),sy*(H/2-.3),b+.02,.14,.04,0,24)
  for x,_,z in pins:term(x,-z,-1 if x<0 else 1,b)
  for l in L['leds']:led('led_'+l['id'],l['x'],-l['z'],b)
  for n in L['knobs']:knob(n['id'],n['x'],-n['z'],b,n['r'])
  for c in L['screens']:box('window',c['x'],-c['z'],b+.03,c['w']+.16,c['h']+.16,.06,.02)
  if L.get('lever'):
   x,z=L['lever'];y=-z
   disk('chrome',x,y,b+.06,.4,.12,0,6)
   disk('chrome',x,y,b+.22,.24,.3,0,32)
   M.primitive_cone_add(vertices=24,radius1=.12,radius2=.085,depth=1.05,location=(x,y,b+.86));finish('lever')
   M.primitive_uv_sphere_add(radius=.17,location=(x,y,b+1.42));finish('lever')
  if L.get('cap'):
   x,z=L['cap'];y=-z
   disk('black',x,y,b+.08,.66,.16)
   disk('chrome',x,y,b+.18,.58,.05)
   disk('capbtn',x,y,b+.32,.48,.26)
   disk('capbtn',x,y,b+.46,.4,.04)
  if L.get('digit'):
   x,z,w,h=L['digit'];y=-z;t=b+.36
   box('black',x,y,b+.18,w,h,.36,.05)
   box('face',x,y,t,w-.24,h-.24,.02,.01)
   dw,dh,q=w*.6,h*.72,w*.13;cx=x-w*.04
   for j,(px,py,hor) in enumerate([(0,dh/2,1),(dw/2,dh/4,0),(dw/2,-dh/4,0),(0,-dh/2,1),(-dw/2,-dh/4,0),(-dw/2,dh/4,0),(0,0,1)]):
    o=box('seg'+str(j),cx+px,y+py,t+.02,dw-q*1.1 if hor else q,q if hor else dh/2-q*1.1,.04,q*.45)
   disk('segdp',cx+dw/2+q*1.3,y-dh/2,t+.02,q*.55,.04)
  if L.get('chip'):
   x,z=L['chip'];y=-z
   box('black',x,y,b+.3,2.3,1.3,.36,.04)
   for a in [-1,1]:
    for i in range(4):
     px=x-.825+.55*i
     box('silver',px,y+a*.72,b+.24,.18,.18,.08,.01)
     box('silver',px,y+a*.8,b+.1,.18,.06,.28,.01)
   disk('graphite',x-1.15,y,b+.48,.18,.03)
   disk('graphite',x-.82,y-.38,b+.48,.08,.03)
   label('NE555',x+.12,y,b+.485,.3)
  return
 if L and k in ['supply','wave']:
  W,H,b=L['w'],L['h'],1.34
  box('case',0,0,.66,W,H,1.32,.2)
  for sx in [-1,1]:
   for sy in [-1,1]:disk('black',sx*(W/2-.5),sy*(H/2-.5),.03,.3,.06)
  box('panel',0,0,b-.02,W-.34,H-.34,.04,.03)
  for x,_,z in pins:post('red' if x<0 else 'black',x,-z,b)
  for l in L['leds']:led('led_'+l['id'],l['x'],-l['z'],b)
  for n in L['knobs']:knob(n['id'],n['x'],-n['z'],b,n['r'])
  for c in L['screens']:box('window',c['x'],-c['z'],b+.03,c['w']+.18,c['h']+.18,.06,.02)
  for c in L['keys']:
   box('black',c['x'],-c['z'],b+.03,c['w']+.1,c['h']+.1,.06,.02)
   box('key_'+c['id'],c['x'],-c['z'],b+.11,c['w'],c['h'],.14,.04)
  return
 for i,(x,z,ny) in enumerate(pins):
  y=-ny
  if k=='dmm':
   disk('black',x,y,.96,.24,.1);disk('red' if i==0 else 'black',x,y,1.03,.19,.06);disk('black',x,y,1.04,.1,.08)
   continue
  disk('black',x,y,z-.19,.277,.13);disk('gold',x,y,z-.1,.225,.18,0,12)
  disk('chrome',x,y,z,.178,.086);screw(x,y,z+.05,.136)
 if k in ['pack','aa']:
  w=3.48 if k=='pack' else 1.93
  box('black',0,0,.22,w,6.61,.44,.16)
  for a in [-1,1]:
   box('graphite',0,2.68*a,.69,w,.29,1.02,.09)
   box('graphite',a*(w/2-.08),0,.42,.16,5.7,.6)
  # Side by side in series, the cells face opposite ways. e is +1 when a
  # cell's + end is at the pack's + terminal.
  for x,e in ([(0,1)] if k=='aa' else [(-.789,1),(.789,-1)]):
   disk('chrome',x,0,1,.715,5.09,2)
   disk('sleeve',x,.5*e,1,.724,3.97,2)
   disk('copper',x,-1.99*e,1,.725,1.02,2)
   disk('gold',x,-1.42*e,1,.73,.065,2)
   disk('chrome',x,-2.54*e,1,.27,.15,2)
   label('VOLT',x,.12*e,1.729,.53,'ivory',pi2*e)
   label(('AA   1.5V' if k=='aa' else 'AA   1.2V'),x,1.45*e,1.73,.217,'ivory',pi2*e)
   # The X-ray hides the sleeve and shows its own marks.
   label('+',x,-1.97*e,1.736,.59,'black' if k=='aa' else 'sleeve')
   label('–',x,2.14*e,1.735,.48)
  if k=='pack':
   # Nickel contacts stand between the cell ends and the end walls and fold
   # over the walls. The one at the far end links the cells in series.
   def clip(x,y,w):
    s=1 if y>0 else -1
    box('silver',x,y,.92,w,.05,1.14,.01);box('silver',x,y+s*.13,1.23,w,.3,.05,.015)
   clip(0,2.6,2.3)
   for x in [-.789,.789]:clip(x,-2.6,.8)
   # + comes straight down the near wall to its post. − returns along the
   # side rail to the post at the far end.
   box('silver',-.789,-2.84,.84,.3,.05,.8,.01)
   box('silver',-.4,-2.84,.5,1.08,.05,.13,.01)
   box('silver',1.33,-2.74,1.23,.5,.13,.05,.015)
   box('silver',1.64,-2.74,.99,.13,.13,.53,.015)
   box('silver',1.64,0,.745,.13,5.6,.05,.015)
   box('silver',1.64,2.85,.61,.13,.05,.32,.01)
   box('silver',.84,2.9,.47,1.73,.13,.05,.015)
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
 elif k=='motor':
  disk('silver',0,0,1.13,1.19,2.16)
  disk('black',0,0,2.15,1.21,.25)
  disk('chrome',0,0,2.4,.21,.55)
  disk('fan',0,0,2.77,.39,.48)
  for i in range(5):
   a=i*2*pi/5;o=box('fan',cos(a)*.97,sin(a)*.97,2.75,1.44,.64,.18,.09);o.rotation_euler=(.32,0,a)
 elif k=='nine':
  box('sleeve',0,0,.91,2.65,4.43,1.77,.19);box('copper',0,1.67,.91,2.66,1,1.78,.16);label('9V',0,0,1.81,1)
 elif k=='probe':
  disk('black',0,0,.29,.29,3.5,2);disk('tip',0,1.46,.29,.31,.25,2)
 elif m in ['volt','dmm'] or k in ['wave','supply']:
  box('yellow' if k=='dmm' else 'graphite',0,0,.51,3.65,4.6,.99,.24)
  box('black',0,0,1,3.22,3.9,.22,.1)
  if m=='volt':
   box('ivory',0,.92,1.12,2.97,1.5,.09)
   for i in range(-10,11):box('black',i*.126,1.44,1.17,.02,.23 if i%5==0 else .109,.012)
   label('V' if k=='volt' else 'A',0,.78,1.18,.48,'black')
  else:
   box('window',0,1.28,1.13,2.86,1.12,.05,.02)
   disk('graphite',0,-.62,1.13,.88,.06,0,48)
   disk('black',0,-.62,1.17,.74,.06,0,48)
   disk('knob_dial',0,-.62,1.3,.62,.3,0,48)
   box('knob_dial',0,-.62,1.5,.32,1.28,.16,.07)
   box('knobmark_dial',0,-.62+.42,1.585,.08,.38,.01,.004)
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

  elif m=='npn':
   box('black',0,0,1.19,1.48,1,1.52,.23);label('2N3904' if k=='npn' else '2N3906',0,0,1.96,.286)
   for a in [-1,0,1]:disk('silver',a*.52,0,.45,.05,.7)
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
