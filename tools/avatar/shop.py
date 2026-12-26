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
c=shop("blazer",Cloth(O+"male_elegantsuit01",[2,4,5,6,7,8,9,10,11,12,13,14,15,16,21,22],slots={k:3 for k in(11,12,13,14,15,16,21,22)})).unline().settle(.013).close_vent().clear(UP+LOW,.005)
c=shop("jacket",Cloth(O+"male_casualsuit05",range(15))).unline().settle(.016).push(.004).clear(UP+LOW,.006)
c=shop("coat",Cloth(O+"toigo_suit_with_jacket_and_bowtie",list(range(8,19)),slots={k:3 for k in(8,9,10,11)})).unline().settle(.016).close_vent().push(.006).clear(UP+LOW,.008).skirt(.52,.10,.004,4); m=c.X[c.T].mean(1); c.slot[(np.abs(m[:,0])<.035)&(m[:,1]>.99)&(m[:,1]<1.1)&(m[:,2]<-.05)]=6; c.back_panel(.525,.1)
# --- feet and heads
shop("sneakers",Cloth("shoes_shoes06",[0,1,2,3,4,5],tex="outfit_shoes06",slots={2:3,3:3})).clear([],body=.002)
shop("shoes",Cloth("shoes_shoes01",[0,1,2,3],tex="outfit_shoes01",slots={1:3,3:3})).clear([],body=.002)
c=shop("boots",Cloth("shoes_shoes01",range(6),tex="outfit_shoes01",slots={1:3,3:3,4:6,5:6})); c.push(np.where(np.isin(np.arange(len(c.X)),c.T[c.slot==6]),.0085,0)).smooth(3).clear([],body=.002)
shop("hat",Cloth("hat_fedora01",tex="outfit_fedora01"))
