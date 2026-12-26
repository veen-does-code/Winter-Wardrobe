from garments import *
CR=Y["crotch"]
SHIRT=dict(neck=dict(r=.072,front=.078,back=.056),coll=dict())
def tee(P,fit=1,**k): return top(P,"tee",.014,.014,.68,rib_neck=.013,fit=fit)
def shirt(P,fit=1): return top(P,"shirt",.013,.012,2.0,placket=True,btn=([1.37,1.28,1.19,1.10,1.01,.92],.003,2),cuffband=.16,fit=fit,**SHIRT)
def kurta(P,fit=1): return top(P,"kurta",.014,.013,2.0,neck=dict(r=.072,front=.080,back=.056),coll=dict(h=.03,fall=.004,out=.001,point=0),btn=([1.38,1.33,1.28],.0,2),ext=(.56,.10,.006,5),fit=fit)
def dress(P,fit=1): return top(P,"dress",.007,.008,.55,neck=dict(r=.088,front=.105,back=.066),ext=(.50,.42,.016,7),hang_=.93,k=.55,fold=.001,fit=fit)
def sweater(P,fit=1): return top(P,"sweater",.024,.020,2.02,neck=dict(r=.080,front=.092,back=.06),rib_neck=.016,band=.055,cuffband=.2,fold=.004,fit=fit)
def sweatshirt(P,fit=1): return top(P,"sweatshirt",.026,.022,2.02,neck=dict(r=.080,front=.092,back=.06),rib_neck=.016,band=.05,cuffband=.2,fold=.005,armfold=.005,fit=fit)
def hoodie(P,fit=1): return hood(top(P,"hoodie",.027,.023,2.02,neck=dict(r=.084,front=.1,back=.062),band=.05,cuffband=.2,pocket=[(0,.965,.27,.15,0)],fold=.005,armfold=.005,fit=fit),P)
def cardigan(P,fit=1): return top(P,"cardigan",.024,.020,2.02,neck=dict(r=.080,front=.092,back=.06),gap=[(.7,.012),(1.12,.006),(NY-.04,.06),(1.6,.07)],band=.05,cuffband=.18,btn=([1.10,1.02,.94],.014,5),pocket=[(.10,.95,.10,.10,0)],fold=.004,fit=fit)
def vest(P,fit=1): return top(P,"vest",.022,.016,2.02,neck=dict(r=.080,front=.092,back=.06,v=.13,vw=.062),rib_neck=.014,band=.05,sleeveless=.42,fold=.003,fit=fit)
OUT=dict(neck=dict(r=.080,front=.09,back=.06))
def blazer(P,fit=1,name="blazer"): return top(P,name,.032,.024,1.95,hem=CR-.0,gap=[(.7,.035),(.95,.004),(1.06,.001),(NY-.05,.062),(1.6,.07)],ext=(CR-.055,.015,.0,3),lapel=(1.06,.075),coll=dict(h=.02,fall=.036,out=.022,point=.0),pocket=[(.105,.945,.13,.045,0)],btn=([1.035,.955],.012,3),fold=.001,armfold=.002,hang_=.955,fit=fit,**OUT)
def jacket(P,fit=1): return top(P,"jacket",.033,.027,2.0,hem=.93,gap=[(.7,.03),(1.1,.035),(NY-.02,.055),(1.6,.06)],zip_=True,band=.045,cuffband=.14,coll=dict(h=.03,fall=.045,out=.026,point=.02),pocket=[(.105,1.05,.09,.012,1)],fold=.003,armfold=.005,fit=fit,**OUT)
def fleece(P,fit=1): return top(P,"fleece",.036,.029,2.0,gap=[(.7,.012),(1.2,.014),(NY-.02,.05),(1.6,.055)],zip_=True,cuffband=.1,coll=dict(h=.055,fall=.006,out=.004,point=0,stand=-.006),pocket=[(.10,.98,.10,.012,1)],fold=.004,armfold=.005,fit=fit,**OUT)
def coat(P,fit=1): return top(P,"coat",.036,.029,1.98,gap=[(.3,.045),(.7,.035),(.98,.012),(1.12,.010),(NY-.05,.064),(1.6,.07)],ext=(.50,.12,.008,4),lapel=(1.12,.088),coll=dict(h=.026,fall=.052,out=.028,point=.0),pocket=[(.115,.93,.14,.05,0)],btn=([1.10,.98],.022,3),fold=.002,armfold=.003,hang_=.975,fit=fit,**OUT)
W_=1.005
def trousers(P,fit=1): return legs(P,"trousers",W_,.075,.008,.018,.988,0,fit=fit)
def jeans(P,fit=1): return legs(P,"jeans",W_-.015,.07,.007,.013,.978,0,fit=fit,pockets=True,fold=.003,cuff=0)
def shorts(P,fit=1): return legs(P,"shorts",W_,.54,.008,.024,.97,.0,fit=fit)
def skirt_(P,fit=1): return skirt(P,"skirt",.56,.38,.012,9,fit=fit)
def saree(P,fit=1): return skirt(P,"saree",.06,.28,.010,12,fit=fit)
def boots(P,fit=1): return foot(P,"boots",.095,.058,.03,.012,.010,"boot")
def sneakers(P,fit=1): return foot(P,"sneakers",.0,.052,.028,0,.010,"sneaker")
def shoes(P,fit=1): return foot(P,"shoes",-.012,.046,.016,.014,.007,"shoe")
ALL=dict(tshirt=tee,shirt=shirt,kurta=kurta,dress=dress,sweater=sweater,sweatshirt=sweatshirt,hoodie=hoodie,cardigan=cardigan,vest=vest,blazer=blazer,jacket=jacket,fleece=fleece,coat=coat,trousers=trousers,jeans=jeans,shorts=shorts,skirt=skirt_,saree=saree,boots=boots,sneakers=sneakers,shoes=shoes,
 beanie=lambda P,fit=1:headwear(P,"beanie"),cap=lambda P,fit=1:headwear(P,"cap"),hat=lambda P,fit=1:headwear(P,"hat"),gloves=lambda P,fit=1:gloves(P),scarf=lambda P,fit=1:scarf(P,.034))

def prime():
    """fix every garment's topology on the reference body"""
    for f in ALL.values(): f(REF)
    for h in("short","long"): hair(REF,h)
prime()
