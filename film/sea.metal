// The other shore. Ray intersections in a second space of metre-scale units.
// +Y is up, the sun is at azimuth zero, the sea lives at y = 0.
// The inclined, partly submerged ring echoes the turning of the bezel.
struct Shore {
    float3 eye;
    float3 f;
    float3 right;
    float focal;
    float3 sun;
    float size;
    float time;
    float pixel;
    float journey;
    bool tall;
};

inline Shore shore_cam(constant BmCustomUni &u) {
    float t=u.time_s;
    float p=saturate((t-11.18f)/8.12f);
    float c=1.f-pow(1.f-p,2.2f);
    float lean=u.params[9];
    float3 eye=float3(-7.5f*pow(1.f-p,2.12f),1.43f+4.1f*pow(1.f-p,2.85f),mix(73.f,35.f,c));
    float3 aim=float3(0.68f-1.73f*(1.f-p),4.93f+0.14f*(1.f-p),0.f);
    float3 f=normalize(aim-eye);
    float3 across=normalize(cross(f,float3(0.f,1.f,0.f)));
    float3 right=normalize(across*sqrt(1.f-lean*lean)+cross(across,f)*lean);
    float fit = u.w < u.h ? 2.18f : 1.23f;
    float focal=(0.51f+0.105f*c)*fit;
    float3 solar=normalize(float3(0.021f,0.128f,-1.f));
    return Shore{eye,f,right,focal,solar,0.0351f*u.params[13],t,1.f/(focal*float(u.w)),c,u.w<u.h};
}

inline float3 viewray(Shore w,float2 xy) {
    return normalize(w.f*w.focal+w.right*xy.x-cross(w.right,w.f)*xy.y);
}


// The background is a clean photographic survey of the valley. A ray hits
// the converging walls or the high sky. A mirrored ray starts at a wave,
// so the slopes, the coast and the apparent skyline all agree.
constexpr sampler valley_sampler(coord::normalized, address::clamp_to_edge, filter::linear, mip_filter::linear);
inline float3 negative_from_print(float3 rgb) {
    // Restore log exposure before putting the plate through the film stock.
    float3 y=rgb-float3(0.491f);
    float3 ev=-2.474f+y*(7.5f+y*y*(5.91f+23.f*y*y));
    return exp2(ev);
}
inline float3 valley_coord(Shore w,float3 eye,float3 d) {
    // Side walls recede from 270 m to 2.4 km. Solve the two planes in
    // metres relative to the reference camera, with a far saddle between.
    float3 o=eye-float3(.05f,0.f,35.f);
    float front=max(0.03f,-d.z);
    float hillside=smoothstep(.36f,.61f,d.y);

    float tFar=(2370.f+o.z)/front;
    float tWest=(218.f+o.x+.060f*o.z)/max(.002f,-d.x+.060f*front);
    float tEast=(236.f-o.x+.065f*o.z)/max(.002f,d.x+.065f*front);
    float t=min(tFar,min(tEast,tWest));
    float farAir=mix(1.f,22.f,hillside);
    float3 at=o+d*(t*farAir);
    float z=max(.02f,-at.z);
    float az=atan2(at.x,z)-.021f;
    // Match the horizontal angle covered by the film at each end of the
    // widening move. Reserve the shoulders for off-axis reflections.
    float axis=(w.tall?1.255f:.824f)*mix(.656f,1.f,w.journey);
    float x=abs(az)*axis;
    if(x>.43f) x=.43f+.069f*tanh((x-.43f)*14.493f);
    float y=at.y/z;
    y=w.tall?.946f*atan(y):1.225f*y;
    if(y>.52f) y=.52f+.126f*tanh((y-.52f)*7.9365f);
    float2 uv=float2(.5f+copysign(x,az),.647f-y);
    return float3(uv,t);
}
inline float3 valley(Shore w,float3 eye,float3 d,float3 uvz,texture2d<float> walls, bool reflected) {
    float2 uv=uvz.xy;
    uv.y=min(uv.y,.648f);
    float footprint=w.pixel*1586.f*(w.tall?1.315f:.835f);
    float lod=max(0.f, log2(footprint)-.84f);
    if(reflected) lod=max(lod,2.0f);
    float3 print=walls.sample(valley_sampler,uv,level(lod)).rgb;
    float overhead=smoothstep(.495f,.646f,(.647f-uv.y));
    print=mix(print,float3(.125f,.186f,.24f),overhead*overhead);
    float warmth=saturate((print.r-print.b)*2.6f);
    print*=mix(float3(.961f,.99f,1.017f),float3(.994f,1.045f,.902f),warmth);
    if(reflected) print*=float3(.796f,.824f,.966f);
    float3 col=negative_from_print(print);
    // The negative keeps a little more density in granite's open shadows.
    col*=float3(1.04f,1.035f,.99f);
    float amount=smoothstep(.565f,.655f,uv.y);
    if(amount>0.f){
        float2 pos=(eye+d*uvz.z).xy;
        float vapor=haze(float2(.015f,.17f)*pos+float2(-w.time*.042f,.031f*w.time));
        float dust=amount*amount*smoothstep(.24f,.8f,vapor)*.19f;
        col=mix(col,float3(.273f,.194f,.168f),dust);
    }
    float dist=length(d-w.sun);
    float rad=w.size, edge=reflected?.007f:w.pixel*.63f;
    float disc=1.f-smoothstep(rad-edge,rad+edge,dist);
    float glow=exp(-34.f*max(0.f,dist-rad));
    col+=(reflected?.195f:1.f)*(float3(.58f,.32f,.109f)*glow+float3(.302f,.125f,.022f)*exp(-8.5f*dist));
    if(!reflected) col+=float3(13.9f,9.19f,3.68f)*disc;
    return col;
}

inline float eased_rect(float2 p,float2 b,float radius) {
    float2 q=abs(p)-b+radius;
    return length(max(q,0.f))+min(max(q.x,q.y),0.f)-radius;
}
inline float hoop_distance(float2 rz) {
    float body=eased_rect(rz-float2(8.79f,0.f),float2(0.56f,0.682f),0.116f);
    float lip=eased_rect(rz-float2(8.28f,0.4f),float2(0.142f,0.42f),0.042f);
    float rib=eased_rect(rz-float2(9.31f,0.23f),float2(0.101f,0.251f),0.065f);
    float gold=eased_rect(rz-float2(7.81f,0.18f),float2(0.058f,0.31f),0.027f);
    float line=eased_rect(rz-float2(9.74f,-0.27f),float2(0.039f,0.127f),0.024f);
    float skirt=eased_rect(rz-float2(9.45f,-.26f),float2(.295f,.234f),.052f);
    float seat=eased_rect(rz-float2(8.12f,.14f),float2(.285f,.264f),.081f);
    return min(min(min(body,lip),min(rib,gold)),min(min(skirt,seat),line));
}
inline float3 rotate_axis(float3 q,float angle) {
    float2 z=turn2(q.xz,angle);
    return float3(z.x,q.y,z.y);
}
inline float gate_yaw(Shore w) { return -0.275f-0.143f*(1.f-w.journey); }
inline float3 aperture(Shore w,float3 eye,float3 d,float3 bg, float stop) {
    float3 center=float3(0.f,6.0f,0.f);
    float tilt=gate_yaw(w);
    float3 o=rotate_axis(eye-center,tilt);
    float3 rd=rotate_axis(d,tilt);
    if(rd.z>=-0.09f) return bg;
    float q=-o.z/rd.z;
    if(q < -1.5f) return bg;
    float3 local=o+rd*q;
    float radius=length(local.xy);
    if(radius<6.5f || radius>11.09f) return bg;
    float bias=max(0.002f,w.pixel*q*0.09f);
    float stepDepth=max(0.002f,q+1.10f/rd.z);
    float3 at;
    float2 rz;
    float gap=2.f;
    for(int i=0; i<34; ++i) {
        at=o+rd*stepDepth;
        rz=float2(length(at.xy),at.z);
        gap=hoop_distance(rz);
        if(gap<bias || at.z < -1.05f) break;
        stepDepth+=gap;
    }
    if(gap>bias || at.y < -center.y-0.22f || stepDepth<0.f || stepDepth>stop) return bg;
    const float eps=0.004f;
    float2 grad=float2(hoop_distance(rz+float2(eps,0))-hoop_distance(rz-float2(eps,0)),
                       hoop_distance(rz+float2(0,eps))-hoop_distance(rz-float2(0,eps)));
    float3 normal=rotate_axis(normalize(float3(normalize(at.xy)*grad.x,grad.y)),-tilt);
    float3 world=eye+d*stepDepth;
    float3 spec=reflect(d,normal);
    float r=rz.x;
    float a=atan2(at.y,at.x);
    float wind=0.039f*w.time;
    float key=.48f+.47f*cos(a-1.94f);
    float stripe=sin(284.f*(a-wind));
    float facing=dot(d,normal);
    float3 v=normal;
    float inner=1.f-smoothstep(7.84f,8.09f,r);
    float border=smoothstep(9.67f,9.75f,r);
    float scribe=bell((r-8.56f)/.021f)+bell((r-9.012f)/.017f);
    float copper=saturate(.51f*(1.f-smoothstep(8.05f,8.21f,r))+inner+border+scribe);
    float rim=1.f-saturate(-facing);
    float polish=.962f+.038f*cos(r*208.f);
    float3 nickel=float3(.0061f,.0071f,.0089f)+float3(.007f,.012f,.017f)*pow(max(0.f,spec.y),1.2f);
    float3 brass=float3(.067f,.039f,.023f);
    float3 matter=mix(nickel,brass,copper)*(.64f+.49f*key);
    float up=smoothstep(-.4f,1.f,spec.y);
    float outside=smoothstep(9.14f,9.61f,r);
    float grooves=mix(1.f,.42f+.58f*smoothstep(-.45f,.64f,stripe),outside);
    float3 warm=float3(1.397f,.523f,.121f);
    float3 silver=float3(.88f,.845f,.865f);
    float internal=1.f-smoothstep(.025f,.71f,dot(v,normalize(float3(world.x,world.y-6.f,0.f))));
    float highlight=exp(36.f*(cos(a-2.71f)-1.f))+.87f*exp(23.f*(cos(a+2.79f)-1.f))+.27f*exp(25.f*(cos(a-.46f)-1.f));
    float edge=bell((r-8.158f)/.035f)+.42f*bell((r-9.378f)/.018f);
    float coating=bell((r-8.012f)/.079f)+.78f*bell((r-7.786f)/.045f);
    float diffuse=saturate(dot(v,w.sun));
    matter+=mix(silver,warm,.26f+.71f*copper)*(.002f+.0059f*up)*(.28f+.72f*key);
    matter+=warm*(.19f+.74f*key)*(scribe*.23f+edge*.57f+border*.93f);
    matter+=warm*(.014f+.109f*key+1.09f*highlight)*(coating*.69f+inner*.29f+internal*inner*(1.f-rim));
    matter*=mix(1.f,.68f+1.63f*bell((r-7.835f)*32.f),inner);
    matter+=warm*.297f*diffuse*diffuse;
    float shine=exp(52.f*(cos(a-2.61f)-1.f))+exp(61.f*(cos(a+2.93f)-1.f));
    matter+=warm*(.42f*shine+.197f*up)*bell((r-7.96f)*7.56f);
    matter+=float3(4.6f,2.12f,.703f)*exp(-norm3(spec-w.sun)*39.f);
    matter+=warm*rim*rim*(.16f+.24f*key);
    matter*=grooves*polish*(.77f+.23f*smoothstep(8.21f,8.59f,r));
    matter+=float3(.028f,.023f,.019f)*outside*max(stripe,0.f)*(.23f+key);
    // Moving caustics are confined to the inside of the wet lower lip.
    float low=max(0.f,world.y);
    float wet=exp(-low*1.32f);
    float sunSide=saturate(dot(normal,normalize(-float3(at.x,0.f,0.03f))));
    float2 brush=float2(66.f*float2(sin(a),cos(a))+r*9.f);
    float patina=noise2(brush)+0.51f*noise2(brush*4.54f);
    float y=low+0.29f*noise2(world.xz*1.25f+0.51f*w.time);
    float path=sin(19.1f*y-1.61f*w.time+1.9f*sin(6.2f*y+world.x*2.1f+0.73f*w.time));
    float shimmer=wet*sq(sq(0.5f+0.5f*path))*(sunSide+0.19f);
    matter*=mix(0.944f,1.05f,patina);
    matter*=1.f-0.4f*exp(-low*9.f);
    matter+=float3(0.43f,0.167f,0.032f)*shimmer;
    float dust=(1.f-exp(-stepDepth*0.0013f));
    return matter+float3(.012f,.016f,.023f)*wet+float3(0.046f,0.057f,0.079f)*dust;
}


inline float3 upper(Shore w,float3 o,float3 d,float3 coord,texture2d<float> walls,bool reflected) {
    float3 c=valley(w,o,d,coord,walls,reflected);
    return aperture(w,o,d,c,1.e7f);
}

// Stationary wave modes, ordered by wavelength. Precompute k, heading,
// frequency (gravity and surface tension), phase and amplitude once so
// the surface solver need only evaluate the advancing sinusoid.
struct WaveBand {
    float k,dx,dz,speed,phi,slope;
};
constant WaveBand wind[22]={
    {1.94200000f,0.80119742f,0.59840011f,4.36480950f,0.00000000f,0.02721600f},
    {2.64694600f,-0.36169745f,0.93229553f,5.09587212f,1.42800000f,0.03089735f},
    {3.60778740f,0.40434271f,-0.91460755f,5.94944278f,5.71200000f,0.02161541f},
    {4.91741422f,0.49207389f,0.87055344f,6.94612357f,12.85200000f,0.02818171f},
    {6.70243559f,-0.24767738f,0.96884257f,8.11006620f,22.84800000f,0.02815549f},
    {9.13541970f,-0.30214402f,-0.95326229f,9.46968243f,35.70000000f,0.02070620f},
    {12.45157706f,-0.33676773f,0.94158775f,11.05860882f,51.40800000f,0.02870281f},
    {16.97149953f,0.91300000f,-0.40800000f,12.91712611f,69.97200000f,0.02519756f},
    {23.13215386f,-0.77966866f,-0.62619229f,15.09444920f,91.39200000f,0.01642018f},
    {31.52912571f,-0.61141570f,0.79130957f,17.65276408f,115.66800000f,0.01811315f},
    {42.97419834f,0.91300000f,-0.40800000f,20.67485959f,142.80000000f,0.01129550f},
    {58.57383234f,-0.51484529f,-0.85728311f,24.27921703f,172.78800000f,0.00850453f},
    {79.83613348f,-0.30993288f,0.95075844f,28.65044719f,205.63200000f,0.00886300f},
    {108.81664993f,0.26158218f,0.96518121f,34.10045006f,241.33200000f,0.00509163f},
    {148.31709385f,0.40123803f,-0.91597382f,41.18772309f,279.88800000f,0.00446818f},
    {202.15619892f,0.03898141f,0.99923994f,50.93629869f,321.30000000f,0.00421960f},
    {275.53889913f,0.91300000f,-0.40800000f,65.20023416f,365.56800000f,0.00234467f},
    {375.55951952f,0.75755392f,-0.65277260f,87.20135441f,412.69200000f,0.00234518f},
    {511.88762510f,0.11629199f,0.99321507f,122.25870580f,462.67200000f,0.00195830f},
    {697.70283301f,0.46674933f,0.88438965f,178.82225284f,515.50800000f,0.00111778f},
    {950.96896140f,0.91300000f,-0.40800000f,270.12791387f,571.20000000f,0.00121488f},
    {1296.17069439f,0.23738393f,0.97141591f,416.96640559f,629.74800000f,0.00089020f},
};

// Deep-water gravity waves and capillary ripples. Slope is the analytical
// derivative of the same height that the incoming ray intersects. The two
// wave trains travel up the valley, with a smaller cross-wind return.
inline float3 waves(float2 x,float t,float footprint,int terms,float2 toe) {
    float3 v=0.f;
    float2 offset=float2(.104f,.176f)*sin(.71f*x+.222f*x.yx+.43f*t);
    for(int j=0;j<terms;j++) {
        WaveBand band=wind[j];
        float k=band.k;
        float2 dir=float2(band.dx,band.dz);
        float fade=1.f-smoothstep(.91f,3.64f,k*footprint);
        if (fade<=.001f) break;
        float phase=k*dot(x+offset,dir)+band.phi-band.speed*t;
        float si=sin(phase), co=cos(phase);
        float weight=fade*band.slope;
        float crest=si+.147f*si*si-.0735f;
        float2 grad=dir*co*(1.f+.294f*si);
        v+=weight*float3(crest/k,grad);
        offset-=.64f*weight/k*grad;
    }
    // Radial waves break around the immersed metal at both shoulders.
    float2 delta=x-sign(x.x)*toe;
    float dist=length(delta);
    if (dist<8.f) {
        float2 dir=delta/max(.001f,dist);
        float ring=dist*10.93f-t*9.08f;
        float amp=.018f*exp(-.65f*dist)*(1.f-smoothstep(5.f,8.f,dist));
        v+=amp*float3(sin(ring),dir*(10.93f*cos(ring)-.65f*sin(ring)));
    }
    return v;
}

inline float3 lake(Shore w,float3 o,float3 d,float3 coord,texture2d<float> walls) {
    float distance=o.y/max(.0001f,-d.y);
    float t=.45f*(w.time-10.f);
    float yaw=-gate_yaw(w);
    float2 foot=sqrt(8.79f*8.79f-6.f*6.f)*float2(cos(yaw),sin(yaw));
    float pixel=w.pixel*distance;
    float tilt=-d.y;
    // Solve the visible crossing from above. At grazing angles several
    // waves share a pixel, so integrate their missing slopes below.
    float footprint=min(.509f,pixel*min(7.f,1.f/max(.01f,tilt))*.655f);
    float lo=distance-.063f/tilt,hi=distance+.063f/tilt;
    if(distance<128.f) {
        for(int j=0;j<5;j++){
            float3 s=waves(o.xz+distance*d.xz,t,footprint,12,foot);
            float err=o.y+distance*d.y-s.x;
            if(err>0.f) lo=distance; else hi=distance;
            float deriv=tilt+dot(s.yz,d.xz);
            float next=distance+err/max(.03f,deriv);
            distance=next<lo || next>hi ? .5f*(lo+hi):next;
        }
    }
    float3 hit=o+d*distance;
    float3 s=waves(hit.xz,t,footprint,22,foot);
    float2 slope=s.yz;
    float3 n=normalize(float3(-slope.x,1.f,-slope.y));
    float3 refl=reflect(d,n);
    refl.y=abs(refl.y);
    refl=normalize(refl);
    float3 sky=upper(w,hit,refl,valley_coord(w,hit,refl),walls,true);
    float cosine=saturate(dot(-d,n));
    float fresnel=.023f+.977f*pow(1.f-cosine,4.7f);
    float3 deep=float3(.0061f,.0112f,.0184f)*(1.21f+8.8f*s.x-1.89f*s.z);
    float3 c=mix(deep,sky*(.666f+.738f*smoothstep(.12f,.38f,tilt)),fresnel);
    float steel=saturate(1.f-(sky.r+.45f*sky.g)*3.11f);
    c+=float3(.00089f,.0016f,.002f)*steel;
    float glancing=smoothstep(.00f,.079f,refl.y);
    c*=float3(1.f,1.018f,.936f)*(.63f+.37f*glancing);
    c+=float3(.0011f,.0018f,.0022f)*(1.f-smoothstep(.05f,.23f,dot(-d,n)));
    // Draw the reflected solar disc with the unresolved surface spread
    // added in quadrature. The energy remains finite and the path breaks
    // into individual highlights in the foreground.
    float blur=.002f+.013f*smoothstep(.016f,.32f,footprint);
    float2 width=float2(w.size*.743f+blur*.63f,w.size*.76f+blur*1.398f);
    float2 delta=(refl.xy-w.sun.xy)/width;
    float sun=1.f-smoothstep(.77f-blur*16.f,1.18f+blur*18.f,length(delta));
    float strength=w.size*w.size/(width.x*width.y);
    float visibility=smoothstep(-.023f,.052f,cosine);
    c+=float3(22.9f,7.95f,.812f)*sun*strength*visibility*fresnel;
    float far=smoothstep(31.f,212.f,distance);
    float3 farSky=valley(w,hit,normalize(float3(d.x,.075f,d.z)),float3(coord.x,.576f,coord.z),walls,true);
    float line=bell((d.x-w.sun.x)*24.f);
    float detail=noise2(float2(hit.x*.75f,hit.z*.125f)+t*.217f);
    float3 rim=farSky*float3(.91f,.88f,.86f)+float3(1.17f,.499f,.11f)*line;
    rim+=float3(.034f,.038f,.047f)*(1.34f*detail);
    c=mix(c,rim,.88f*far);
    float micro=noise2(hit.xz*float2(2.5f,13.9f)+float2(-t*.281f,t*.942f));
    float glint=smoothstep(.561f,.95f,micro)*line;
    c+=float3(3.62f,1.21f,.173f)*glint*smoothstep(.017f,.093f,footprint);
    float2 run=hit.xz-foot*sign(hit.x);
    float dist=length(run);
    if(dist<4.5f){
        float fine=noise2(hit.xz*34.74f+.71f*t);
        float crest=dist*11.3f-t*8.63f+noise2(hit.xz*7.39f)*2.19f;
        float edge=exp(-1.62f*max(dist-1.0f,0.f));
        float froth=smoothstep(.52f,.86f,fine+1.29f*s.x+.19f*s.z);
        float foam=edge*(.28f+.72f*pow(.5f+.5f*cos(crest),4.f));
        c+=float3(1.21f,.856f,.692f)*foam*froth;
    }
    return aperture(w,o,d,c,distance);
}

// Spray lives in the same inclined frame as the ring. The shoulder wake
// is lit from behind. Its advancing ridge occludes the metal below it.
inline float3 wash(Shore w,float3 d,float3 colour) {
    float angle=gate_yaw(w);
    float3 o=rotate_axis(w.eye,angle),dir=rotate_axis(d,angle);
    if(dir.z>-.12f)return colour;
    float3 loc=o-dir*((o.z-1.14f)/dir.z);
    float x=abs(loc.x)-6.424f;
    if(abs(loc.y)>.96f || abs(x)>4.2f) return colour;
    float t=w.time*1.23f;
    float2 pos=float2(x,loc.y);
    float s=sign(loc.x);
    float2 flow=float2(-t*.54f,t*.26f);
    float structure=haze(pos*float2(4.21f,12.9f)+flow+13.1f*s);
    float lace=noise2(pos*float2(19.1f,62.4f)+t*.98f);
    float froth=noise2(pos*float2(41.f,53.f)+flow*3.13f+s*1.51f);
    float surge=.83f+.17f*sin(t*2.74f+6.3f*x+3.1f*s);
    float shape=bell((x-1.26f)*1.14f)+.68f*bell((x+1.19f)*1.45f)+.29f*bell(x*.52f);
    float motion=shape*surge*(.097f+.496f*structure);
    float h=motion*(.55f+.78f*structure+.18f*lace);
    float rim=bell((loc.y-h+.044f)/(.038f+.022f*shape));
    float mass=smoothstep(-.135f,.023f,loc.y)*(1.f-smoothstep(h-.021f,h+.057f,loc.y));
    float lit=smoothstep(.37f,.87f,.27f*lace+.31f*structure+.42f*froth);
    float mist=bell((loc.y-h-.027f)*8.f)*shape;
    float3 brine=float3(.017f,.024f,.033f);
    float3 sun=float3(1.181f,.768f,.509f);
    float3 foam=brine+sun*((.067f+.28f*lit)*structure+rim*lit*.83f);
    float white=pow(froth,7.f);
    return mix(colour,foam,mass*saturate(.12f+shape)*.88f)
        +mist*(.013f+white*.889f)*sun +lit*sun*rim*shape*(.08f+.71f*white);
}

inline float3 island_view(float2 uv,Shore w,texture2d<float> walls,float2 lens) {
    float3 d=viewray(w,uv);
    float3 aim=w.eye+d*length(w.eye);
    w.eye+=lens.x*w.right+lens.y*cross(w.right,w.f);
    d=normalize(aim-w.eye);
    float3 coord=valley_coord(w,w.eye,d);
    float3 c;
    if(w.eye.y+d.y*coord.z<=0.f) c=lake(w,w.eye,d,coord,walls);
    else c=upper(w,w.eye,d,coord,walls,false);
    c=wash(w,d,c);
    float gap=length(d-w.sun);
    c+=float3(.045f,.013f,.003f)*exp(-8.34f*gap);
    return c;
}
kernel void seascape(device half4 *img [[buffer(0)]], constant BmCustomUni &u [[buffer(1)]],
                      texture2d<float> walls [[texture(0)]],uint2 p [[thread_position_in_grid]]) {
    ExposureRay r=exposure(u,float2(p)+0.5f);
    Shore w=shore_cam(u);
    float t=u.time_s;
    float3 d=viewray(w,r.xy);
    float dist=length(d-w.sun);
    float3 c=0.f;
    float alpha=smoothstep(11.21f,13.7f,t);
    float reveal=smoothstep(0.f,0.59f,alpha*1.94f-dist*1.19f);
    if (reveal>0.f) {
        const float2 tap[4]={float2(-0.375f,-0.125f),float2(0.125f,-0.375f),float2(0.375f,0.125f),float2(-0.125f,0.375f)};
        float coc=smoothstep(.086f,.32f,-d.y/w.eye.y);
        int count=(coc>.006f?12:(d.y<.005f?8:4));
        // High-resolution stills already integrate more spatial samples.
        if(u.w>1760 || u.h>1640) count=coc>.006f?8:4;
        for(int j=0;j<count;j++) {
            float a=float(j)*2.39996323f;
            float2 disk=float2(cos(a),sin(a))*sqrt((float(j)+.5f)/float(count));
            c+=island_view(r.xy+tap[j%4]/float(u.w),w,walls,disk*(.003f+.034f*coc));
        }
        c/=float(count);
    }
    if (t<13.86f) {
        float3 beam=passage(r,infinity_plate(r),1.e30f,u);
        float rise=bell((t-11.83f)*2.92f);
        float wash=exp(-dist*5.62f)+1.13f*bell(dist*7.7f);
        float2 spill=float2(dot(d-w.sun,w.right),dot(d-w.sun,cross(w.right,w.f)));
        wash+=0.19f*bell(spill.y*133.f)*bell(spill.x*3.1f)+0.037f*bell(spill.y*19.f)*bell(spill.x*2.13f);
        c=mix(beam,c,reveal)+float3(2.21f,0.842f,0.283f)*rise*wash;
    }
    img[p.y*u.stride+p.x]=half4(half3(max(0.f,c)),1.h);
}
