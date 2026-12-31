// AFTERLIGHT. Shared scene-linear air and spectrum.
// All positions in this pass refer to the actual, moving camera of the film.
struct ExposureRay {
    float3 eye;
    float3 dir;
    float2 xy;
    float pixel;
};

inline ExposureRay exposure(constant BmCustomUni &u, float2 pixel) {
    float2 xy = (pixel - 0.5f * float2(u.w,u.h))/float(u.w);
    float3 eye = float3(u.params[0],u.params[1],u.params[2]);
    float3 f = float3(u.params[4],u.params[5],u.params[6]);
    float3 r = float3(u.params[8],u.params[9],u.params[10]);
    float3 dir = normalize(f*u.params[3]+r*xy.x-cross(r,f)*xy.y);
    return ExposureRay{eye,dir,xy,1.f/(u.params[3]*float(u.w))};
}
inline float sq(float a) { return a*a; }
inline float bell(float x) { return exp(-x*x); }
inline float norm2(float2 a) { return dot(a,a); }
inline float norm3(float3 a) { return dot(a,a); }
inline float krhash(uint x) { return bm_u01(bm_hash(x)); }
inline float hashcell(float2 p) {
    int2 cell = int2(floor(p));
    return krhash(as_type<uint>(cell.x)*1597334677u ^ as_type<uint>(cell.y)*3812015801u);
}
inline float noise2(float2 p) {
    float2 i=floor(p);
    float2 f=fract(p);
    float2 k=f*f*(3.0f-2.0f*f);
    return mix(mix(hashcell(i),hashcell(i+float2(1,0)),k.x),
               mix(hashcell(i+float2(0,1)),hashcell(i+float2(1,1)),k.x),k.y);
}
inline float2 turn2(float2 v, float a) {
    float c=cos(a), s=sin(a);
    return float2(c*v.x-s*v.y,s*v.x+c*v.y);
}
inline float haze(float2 x) {
    float sum=0.f;
    float weight=0.52f;
    for (int i=0; i<5; i++) {
        sum += noise2(x)*weight;
        x=float2(x.x*1.67f-x.y*1.31f, x.x*1.31f+x.y*1.67f)+4.32f;
        weight *= 0.51f;
    }
    return sum;
}

// Dust is distributed on thin parallel slices, so the parallax and occlusion
// come directly from the main camera. A minimum footprint keeps motes stable.
inline float3 motes(ExposureRay r, float stop, float t, bool across, float focus) {
    float dz=across ? r.dir.x : r.dir.z;
    if (dz > -0.125f) return 0.f;
    float3 result=0.f;
    float angle=smoothstep(0.16f,0.63f,-dz);
    float growth=smoothstep(2.3f,6.3f,t);
    float advance=9.25f*min(t,10.28f)-69.f;
    for (uint j=0u;j<11u;j++) {
        float n=float(j);
        float plane=(across ? 13.f : 6.5f)-(across ? 2.45f : 3.23f)*n;
        float d=(plane-(across ? r.eye.x : r.eye.z))/dz;
        if (d<0.45f || d>stop+0.1f || d>56.f) continue;
        float3 hit=r.eye+d*r.dir;
        float2 uv=across ? hit.zy : hit.xy;
        float cell=mix(0.71f,1.87f,krhash(j+19u));
        uv=turn2(uv/cell,0.212f*n)+float2(n*6.48f,-n*1.55f);
        uv+=t*float2(0.017f*sin(n*6.65f),-0.034f+0.009f*cos(n*4.32f));
        float seed=hashcell(floor(uv));
        if (seed<0.892f) continue;
        float2 center=0.2f+0.60f*float2(fract(197.f*seed),fract(seed*1039.5f));
        float dist=length(fract(uv)-center)*cell;
        float defocus=abs(d-focus)*0.0037f;
        float post=0.003f+0.01f*sq(fract(seed*359.f));
        float footprint=0.65f*r.pixel*d;
        float rad=sqrt(sq(post)+sq(defocus)+sq(footprint));
        if (dist>4.f*rad) continue;
        float energy=post/rad;
        float falloff=bell(dist/rad)+0.024f*bell(0.32f*dist/rad);
        float flux=0.4f+0.6f*sq(sin(9.f*seed+t*0.83f));
        float mask=smoothstep(0.45f,3.f,d)*smoothstep(-0.1f,0.2f,stop-d);
        float lit=smoothstep(0.f,0.9f,advance+hit.z)*exp(-0.32f*norm2(hit.xy));
        float3 cast=mix(float3(0.28f,0.52f,0.77f),float3(1.3f,0.66f,0.25f),seed*seed);
        result+=cast*mask*falloff*energy*flux*(0.091f+0.16f*growth+lit*3.25f);
    }
    return angle*result;
}

// A cool pool on the back cloth balances a warmer rim by the aperture.
inline float3 air(ExposureRay r,float depth,float t,float mist) {
    float2 uv=r.xy;
    float2 a=turn2(uv,0.4f);
    float cloud=haze(a*float2(5.f,8.f)+float2(0.83f-0.023f*t,t*0.042f));
    float open=smoothstep(2.8f,6.37f,t);
    float ba=exp(-norm2((uv-float2(-0.16f,-0.24f))*float2(2.4f,3.35f)));
    float bb=exp(-norm2((uv-float2(0.33f,0.17f))*float2(3.7f,6.1f)));
    float bc=exp(-norm2((uv-float2(0.f,-0.03f))*float2(2.8f,4.4f)));
    float3 bg=float3(0.008f,0.021f,0.035f)*ba+float3(0.026f,0.009f,0.008f)*bb
           +open*float3(0.017f,0.021f,0.026f)*bc;
    float focus=length(r.eye)-mix(1.59f,0.07f,open);
    float film=(depth>1e6f ? 1.f : 0.055f);
    float3 dust=motes(r,depth,t,false,focus)+motes(r,depth,t,true,focus);
    return (bg*film*(0.08f+0.78f*cloud*cloud)+dust)*mist;
}

// Approximate anti-reflection colour as the surface grazes the lens.
// It augments the traced image without changing the silhouette or normal.
inline float3 coating(ExposureRay r,float depth,float t) {
    if (depth>1000.f) return 0.f;
    float3 h=r.eye+r.dir*depth;
    float radius=length(h.xy);
    if (radius>2.16f) return 0.f;
    float3 glow=0.f;
    if (t>1.94f && t<4.3f && h.z>1.39f && h.z<1.88f) {
        float3 n=normalize(float3(h.xy,h.z+4.408f));
        float3 back=reflect(r.dir,n);
        float f=smoothstep(0.38f,0.72f,dot(n,-r.dir));
        float ca=exp(-norm2((back.xy-float2(-0.6f,0.48f))*float2(1.75f,3.83f)));
        float cb=exp(-norm2((back.xy-float2(0.27f,-0.46f))*float2(2.34f,4.24f)));
        glow=(float3(0.002f,0.047f,0.045f)*ca+float3(0.018f,0.002f,0.052f)*cb)
            *f*smoothstep(1.94f,3.24f,t)*(1.f-smoothstep(3.24f,4.25f,t))*(1.f-smoothstep(1.92f,2.145f,radius));
    }
    // As the latch releases, a reflection crosses the front crown once.
    // Anchoring the highlight to the curved surface keeps it off the bezel.
    if(t>3.4f && t<4.07f && h.z>1.42f && h.z<2.06f) {
        float u=saturate((t-3.4f)/0.67f);
        float shape=smoothstep(0.f,0.18f,u)*(1.f-smoothstep(0.76f,1.f,u));
        float band=h.x-0.46f*h.y+0.107f*h.y*h.y+2.24f-5.07f*u;
        float light=0.49f*bell(band/0.245f)+0.118f*bell(band/0.62f);
        glow+=float3(0.94f,0.512f,0.217f)*light*shape*(1.f-smoothstep(1.96f,2.15f,radius));
    }
    if (t>4.4f && abs(h.z)>0.35f) {
        float q=abs(r.dir.z);
        float open=smoothstep(4.55f,6.16f,t);
        float diag=bell((h.y+0.23f*h.z-0.34f)*1.27f);
        float3 ed=mix(float3(0.021f,0.051f,0.089f),float3(0.012f,0.128f,0.197f),diag);
        glow=ed*open*mix(0.78f,0.24f,smoothstep(0.f,0.5f,q))*mix(0.42f,1.2f,smoothstep(0.6f,2.15f,radius));
    }
    return glow;
}

// A line integral against the camera ray. q is camera distance, s is
// distance measured down the light path. No camera-facing quads.
struct PathPair {
    float s;
    float q;
    float h;
};
inline PathPair nearest(ExposureRay r, float3 a, float3 direction) {
    float3 w=r.eye-a;
    float b=dot(direction,r.dir), c=dot(r.dir,w);
    float s=(dot(w,direction)-b*c)/max(0.000002f,1.f-b*b);
    float q=s*b-c;
    float3 delta=w+r.dir*q-direction*s;
    return PathPair{s,q,length(delta)};
}

inline float3 visible_band(float k) {
    // Broad spectral overlap in the orange and cyan. k runs red to violet.
    float r=1.4f*bell((k-0.125f)*5.1f)+0.31f*bell((k-0.97f)*10.6f);
    float g=0.69f*bell((k-0.364f)*6.1f)+0.57f*bell((k-0.594f)*7.3f);
    float b=1.07f*bell((k-0.761f)*6.0f)+0.55f*bell((k-0.962f)*8.9f);
    return float3(r,g,b)+0.004f;
}

constant float elementZ[7]={5.937f,3.926f,1.91f,-1.735f,-3.63f,-5.55f,-7.58f};
constant float fluxRadius[7]={0.564f,0.426f,0.253f,0.128f,0.241f,0.308f,0.215f};

// A travelling flag cuts the studio sources behind the outgoing ray.
// By the time the camera trucks past them the six upstream elements are
// rim-lit; only the field lens still carries the full white highlight.
inline float studio_flag(float z,float t) {
    float crossed=saturate((6.f-z)*0.067f);
    return smoothstep(8.36f+0.37f*crossed,9.04f+0.37f*crossed,t)
        *smoothstep(-7.68f,-6.91f,z);
}

inline float3 axial(ExposureRay r,float t,float depth,float front) {
    if (t<6.14f || r.eye.z < -8.5f) return 0.f;
    PathPair axis=nearest(r,float3(0),float3(0,0,1));
    if (axis.q<0.f) return 0.f;
    float z=axis.s;
    float3 hit=r.eye+r.dir*axis.q;
    float h=hit.y-0.029f*z;
    float mask=smoothstep(-0.65f,0.33f,z-front)*smoothstep(-7.76f,-7.53f,z);
    float radius=fluxRadius[0];
    for (uint j=0u;j<6u;j++) {
        float k=saturate((elementZ[j]-z)/(elementZ[j]-elementZ[j+1]));
        radius=mix(radius,fluxRadius[j+1],k);
    }
    float y=h/max(radius,0.06f);
    float softness=0.84f*r.pixel*axis.q+0.021f*smoothstep(9.03f,9.78f,t);
    float attenuation=depth+0.26f<axis.q ? 0.52f : 1.0f;
    // Read the point that actually interrupted this ray. As we drift
    // off axis, the closest point on the beam is behind a different Z
    // than the aperture housing and cannot be used for the silhouette.
    float surface=r.eye.z+r.dir.z*min(depth,1000.f);
    float occult=(1.f-smoothstep(0.31f,0.76f,abs(surface)))
                *smoothstep(0.51f,1.04f,axis.q-depth);
    float3 c=0.f;
    if (mask>0.f && abs(h)<3.0f) {
        float fog=haze(float2(z*0.47f+0.29f*t,h*4.0f+0.004f*t));
        float v=0.48f*bell(1.21f*y)+0.12f*bell(y*0.53f)+0.054f*bell(h*0.7f);
        c=float3(1.0f,0.368f,0.058f)*(fog+0.4f)*v;
        float w=0.0145f+0.012f*radius;
        float s=sqrt(w*w+softness*softness);
        c+=float3(1.0f,0.863f,0.642f)*4.3f*(w/s)*bell(h/s);
        c+=float3(1.f,0.708f,0.362f)*0.48f*bell(h/(0.048f+0.043f*radius));
        // Parallel hairs of light are pinched by the successive lenses.
        for (uint j=0u;j<27u;j++) {
            float k=krhash(1021u+j);
            float b=krhash(24671u+j);
            float y0=radius*(k*1.98f-0.99f)+0.0015f*sin(k*9.f)*abs(z);
            float spread=0.003f+0.012f*b;
            float f=sqrt(spread*spread+softness*softness);
            float g=bell((h-y0)/f)*spread/f;
            c+=mix(float3(0.46f,0.16f,0.034f),float3(1.2f,0.77f,0.32f),b)*g*(0.2f+0.88f*b);
        }
        c*=mask*attenuation*(0.43f+0.41f*(0.47f/radius));
        c+=float3(0.25f,0.062f,0.017f)*bell(z*1.45f)*bell(h*2.15f)*mask;
        c+=float3(1.34f,0.65f,0.31f)*bell((z-0.32f)/0.045f)*bell(h/0.31f)*mask;
    }
    for (uint j=0u;j<7u;j++) {
        float delta=elementZ[j]-front;
        if(delta < -1.33f) break;
        float inv=smoothstep(-0.96f,0.27f,delta);
        float pulse=1.0f+2.4f*bell((delta-0.2f)*0.81f);
        float dz=(z-elementZ[j]);
        float v=0.083f*bell(dz/0.53f)*bell(h/1.6f)+0.62f*bell(dz/0.123f)*bell(h/0.51f);
        float rim=bell((abs(h)-fluxRadius[j])*8.f);
        float3 light=float3(1.f,0.368f,0.07f)*(v+0.35f*bell(dz/0.123f)*rim);
        light+=float3(1.0f,0.81f,0.54f)*bell(h/0.105f)*bell(dz/0.108f)*8.f;
        c+=light*inv*pulse;
    }
    float flag=studio_flag(z,t);
    float3 trail=float3(0.045f,0.014f,0.003f)*bell(h/(radius*0.92f))*mask;
    float3 shafts=mix(c,trail+0.002f*c,flag);
    float3 bounce=float3(0.112f,0.042f,0.007f)*bell(h/0.51f)*mask*(1.f-flag);
    return mix(shafts,bounce,occult)*smoothstep(6.14f,6.68f,t);
}

// A fan begins at the field lens. The colour, caustic, and narrow
// core of each filament all share a single, fixed trajectory in space.
inline float3 prismatic(ExposureRay r,float t,float front,float spread) {
    if (front>-6.92f) return 0.f;
    float3 origin=float3(0.f,-0.21982f,-7.58f);
    float3 sum=0.f;
    float progress=clamp(-front-7.58f,0.f,34.f);
    float advance=smoothstep(-0.43f,0.72f,-front-7.58f);
    float inward=smoothstep(9.51f,11.13f,t);
    // The crossing speed is highest inside the fan. Integrate a wider
    // cone there to avoid alternating bright and dark rails in motion.
    float crossing=smoothstep(8.79f,9.94f,t);
    const int count=212;
    for(int j=0; j<count; j++) {
        float k=(float(j)+0.5f)/float(count);
        float k2=k*2.f-1.f;
        float seed=krhash(7727u+uint(j));
        float v=krhash(31291u+uint(j));
        float3 rgb=visible_band(k);
        rgb.b+=0.18f*bell((k-0.425f)*7.26f);
        rgb.g*=0.92f;
        // A very gentle bow in plan unfolds into an arc as we dolly inside.
        float dx=0.155f-0.5f*k2*k2+0.058f*sin(8.39f*k+0.2f)+0.038f*(seed-0.5f);
        if(j%5==0) dx+=0.064f*sin(float(j)*1.02f);
        float dy=(-0.341f*k2-0.028f*k2*k2+0.0055f*(v-0.5f))*(0.91f+0.047f*seed);
        float3 ray=normalize(float3(spread*dx,spread*dy,-1.f));
        PathPair path=nearest(r,origin,ray);
        float s=path.s;
        float q=path.q;
        if (s<-0.42f || q<0.01f || s>progress+1.0f) continue;
        float h=path.h;
        float l=max(0.f,s);
        float base=0.029f+(0.012f+0.008f*crossing)*l;
        float f=0.7f*r.pixel*q;
        float w=0.0031f+0.00094f*l;
        float fine=sqrt(w*w+f*f+sq(0.0078f*crossing*(l+0.22f)));
        float margin=0.74f+min(11.f,progress*0.39f);
        float leader=progress*mix(0.74f,1.08f,seed);
        float distanceFade=bell(l/(9.6f+10.9f*v));
        float window=smoothstep(-0.42f,0.13f,s)*smoothstep(-0.03f,margin,leader-s)
                    *smoothstep(0.12f,1.7f,q)*distanceFade;
        float envelope=0.65f+0.35f*sin(k*42.f+0.2f);
        float spectral=0.32f+0.70f*sq(sin(21.5f*k-0.35f))+0.4f*sq(sin(44.f*k+0.86f));
        float halo=(0.0038f*bell(h/(base*6.7f))+0.020f*bell(h/base))*(1.f-0.45f*crossing);
        spectral=mix(spectral,0.80f+0.22f*cos(12.f*k-0.9f),crossing*0.82f);
        envelope=mix(envelope,0.72f+0.13f*sin(13.5f*k),crossing*0.9f);
        float stripe=bell(h/fine)*(0.045f+2.55f*pow(seed,6.f))*w/fine;
        stripe+=crossing*0.011f*bell(h/(base*0.8f));
        float hair=sqrt(sq(0.97f*w)+f*f);
        stripe+=crossing*0.035f*bell(h/hair)*w/hair*(0.2f+seed);
        float luminance=(halo+stripe)*window*envelope*spectral;
        float threeD=1.f+1.95f*bell((l-3.85f)/2.1f);
        sum+=rgb*luminance*threeD*mix(0.29f,0.99f,smoothstep(0.f,1.36f,l));
    }
    return sum*advance*mix(0.94f,1.47f,inward);
}

inline float3 passage(ExposureRay r,float3 base,float depth,constant BmCustomUni &u) {
    float t=u.time_s;
    float3 c=base;
    // The trailing sleeve leaves the key as it crosses the right edge.
    // Shape this in object space so that the seven crowns stay illuminated.
    if(t>3.82f && t<6.34f && depth<1000.f) {
        float z=r.eye.z+r.dir.z*depth;
        float limit=3.9f*smoothstep(4.44f,5.57f,t);
        float sleeve=smoothstep(3.68f,5.05f,-z-limit);
        float spill=smoothstep(0.17f,0.309f,r.xy.x)*smoothstep(3.82f,4.53f,t)
                    *(1.f-smoothstep(5.77f,6.34f,t));
        float a=max(c.r,max(c.g,c.b));
        c=mix(c,c*(0.055f/(0.092f+a)),sleeve*spill);
    }
    // At the opening the long upper softbox and a violet bounce travel
    // on the spherical cap. Keep the field behind the coating very dark.
    if(t<3.52f && r.dir.z<-.08f) {
        // Evaluate the cap and the baffle at pixel centre independently of
        // the depth sample. A finite aperture otherwise speckles the rim.
        float3 toEye=r.eye+float3(0.f,0.f,4.40377f);
        float rayB=dot(toEye,r.dir);
        float det=rayB*rayB-dot(toEye,toEye)+sq(6.22377f);
        float3 h=r.eye+r.dir*(-rayB-sqrt(max(det,0.f)));
        float2 bezel=r.eye.xy+r.dir.xy*((2.16f-r.eye.z)/r.dir.z);
        float mask=(1.f-smoothstep(1.96f,2.149f,length(h.xy)))*
                   (1.f-smoothstep(2.102f,2.225f,length(bezel)));
        if(det>0.f && mask>0.f && h.z>1.405f) {
            float3 normal=normalize(float3(h.xy,h.z+4.408f));
            float3 mirror=reflect(r.dir,normal);
            float2 panel=mirror.xy;
            float arc=length((h.xy+float2(-0.24f,0.36f))*float2(1.0f,0.98f));
            float key=bell((arc-2.04f)*3.95f)*bell((h.x+0.41f)*0.71f)*smoothstep(0.33f,1.6f,h.y);
            float skylight=bell((panel.x+0.67f)*2.31f)*bell((panel.y-0.31f)*4.f);
            float violet=bell((h.y+1.13f)*1.69f)*smoothstep(-0.43f,1.93f,h.x);
            float varnish=smoothstep(0.f,0.81f,2.16f-length(h.xy));
            float3 polar=c*float3(0.48f,0.61f,0.90f);
            polar+=float3(0.011f,0.208f,0.26f)*key+float3(0.002f,0.074f,0.102f)*skylight;
            polar+=float3(0.031f,0.001f,0.083f)*violet+float3(0.001f,0.002f,0.011f)*varnish;
            polar+=0.42f*c*smoothstep(0.27f,0.98f,h.x)*bell((h.y-0.38f)*1.53f);
            float rim=bell((length(h.xy)-1.87f)*37.2f);
            polar+=rim*float3(0.003f,0.027f,0.057f)*bell(h.y+0.43f);
            c=mix(c,polar,mask*(1.f-smoothstep(0.34f,3.36f,t)));
        }
    }
    c+=air(r,depth,t,u.params[12]);
    c+=coating(r,depth,t)*u.params[14];
    if (t>8.36f && depth < 1000.f) {
        float z=r.eye.z+r.dir.z*depth;
        float mark=studio_flag(z,t);
        float a=max(c.r,max(c.g,c.b));
        c=mix(c,c*(0.033f/(0.124f+a))+float3(0.0015f,0.0038f,0.006f),mark);
    }
    float front=12.5f-10.52f*(min(11.4f,t)-6.17f);
    float3 b=axial(r,t,depth,front);
    b+=prismatic(r,t,front,u.params[11]);
    return max(0.f,c+b*u.params[7]);
}
inline float3 infinity_plate(ExposureRay r) {
    return float3(0.0016f,0.0029f,0.0068f)+float3(0.027f,0.044f,0.068f)*max(0.f,r.dir.y);
}
kernel void transmit(device half4 *img [[buffer(0)]],constant BmCustomUni &u [[buffer(1)]],
                     const device half4 *src [[buffer(2)]],texture2d<float,access::read> rays [[texture(10)]],
                     uint2 p [[thread_position_in_grid]]) {
    uint i=p.y*u.stride+p.x;
    ExposureRay r=exposure(u,float2(p)+0.5f);
    float3 c=mix(float3(src[i].rgb),infinity_plate(r),smoothstep(10.36f,10.76f,u.time_s));
    float3 colour=passage(r,c,rays.read(p).r,u);
    img[i]=half4(half3(colour),1.h);
}
