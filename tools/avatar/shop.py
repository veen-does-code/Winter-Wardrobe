"""Which artist mesh becomes which garment, and how it's altered."""
from tailor import *
O="outfit_"
# --- bottoms
c=shop("trousers",Cloth(O+"male_casualsuit02",[0,1])); c.refine().smooth(2).push(.004+.003*smooth(.8-c.a.y,0,.4)).clear([],body=.004)
c=shop("jeans",Cloth(O+"male_casualsuit01",[2,3])).clear([],body=.004)
c=shop("shorts",Cloth(O+"male_casualsuit02",[0,1])); c.refine().smooth(2).clip(c.a.y-.53); c.push(.004+.013*smooth(.95-c.a.y,0,.4)).clear([],body=.006)
c=shop("skirt",Cloth(O+"female_elegantsuit01",[0])); c.clip(1.015-c.a.y); c.push(.004).clear([],body=.006)
LOW=["trousers","jeans"]
# --- worn next to the skin
c=shop("tshirt",Cloth(O+"male_casualsuit06",[0,1,2,3])).settle().crew().clear(LOW+["shorts","skirt"],.003,.006); c.trim(c.edge(lambda q:q[1]),.017)
c=shop("shirt",Cloth(O+"male_casualsuit01",[0,1,4,5])).settle().clear(LOW+["shorts","skirt"],.0035,.004).tuck_in(); c.collar=0
c=shop("kurta",Cloth(O+"male_casualsuit03",range(9))).unline(1.33).settle().push(.003).clear(LOW,.004,.006).skirt(.50,.10,.005,5)
c=shop("dress",Cloth(O+"wdg_mycenaean_tunic")).clear([],body=.006)
# --- outerwear
UP=["tshirt","shirt","kurta"]
def suit():
    """a one-piece jacket with its back vent sewn shut"""
    c=Cloth(O+"male_elegantsuit01",[2,4,5,6,7,8,9,10,11,12,13,14,15,16,21,22],slots={k:3 for k in(11,12,13,14,15,16,21,22)}).unline().settle(.013).close_vent().ref(); return c.weld(.014,(np.abs(c.a.x)<.03)&(c.a.z<-.08)&(c.a.w<.1))
def below(c,at_,to,**k):
    """replace everything under the waist with one hanging sheet"""
    c.ref(); c.clip(np.where(c.a.w>.3,1,c.a.y-at_)); c.level(at_,.15); q=(np.bincount(c.T.ravel(),np.repeat(c.slot==3,3),len(c.X))>0)&(c.a.w<.3); c.do(lambda X,B:X+q[:,None]*np.array([0,0,.007])); return c.coat_tails(at_,to,**k)
below(shop("blazer",suit()).clear(UP+LOW,.005).calm(1.20,60).fall(.988,fill=.8),1.04,.845,flare=.03,rows=16,folds=.25,cut=.22,btn=(.985,),lap_=.13)
c=shop("jacket",Cloth(O+"male_casualsuit05",range(15))).unline().settle(.016).push(.004).clear(UP+LOW,.006).fall(.995)
below(shop("coat",suit()).push(.007).clear(UP+LOW,.009).slim_sleeve(.022).calm(1.20,60).fall(fill=.85),1.03,.50)
# --- feet and heads
shop("sneakers",Cloth("shoes_shoes06",[0,1,2,3,4,5],tex="outfit_shoes06",slots={2:3,3:3})).clear([],body=.002)
shop("shoes",Cloth("shoes_shoes01",[0,1,2,3],tex="outfit_shoes01",slots={1:3,3:3})).clear([],body=.002)
c=shop("boots",Cloth("shoes_shoes01",range(6),tex="outfit_shoes01",slots={1:3,3:3,4:6,5:6})); c.push(np.where(np.isin(np.arange(len(c.X)),c.T[c.slot==6]),.0085,0)).smooth(3).clear([],body=.002)
shop("hat",Cloth("hat_fedora01",tex="outfit_fedora01"))
