// World space, metres. A tap radiates through the same differential field as
// the wind. The vertical component bends the surface and the other two turn the
// reflection. Pause and time dilation are handled by the caller.
vec3 disturbance(vec2 point, vec4 impulse, float footprint) {
    float age=impulse.z;
    if(impulse.w<=.0 || age<0. || age>3.8)return vec3(0);
    vec2 r=point-impulse.xy;
    float radius=length(r);
    float phase=radius-age*impulse.w;
    float k=13.75/impulse.w;
    float envelope=exp(-phase*phase*2.4/(impulse.w*impulse.w)-age*.67)*(1.-smoothstep(2.2,3.8,age));
    float amplitude=.0237*impulse.w*smoothstep(0.,.103,age)*envelope*(1.-smoothstep(1.35,4.,k*footprint));
    float derivative=cos(phase*k)*k-sin(phase*k)*phase*4.8/(impulse.w*impulse.w);
    return amplitude*vec3(sin(phase*k),derivative*r/max(.016,radius));
}

// A narrow line of warm sky reflected by the leading slopes of the drop.
// Evaluate at the final water hit, never on a screen-space circle. The
// near and far shoulders catch the light more than the sides.
float catchlight(vec2 point,vec4 impulse,float footprint,float capillary){
    float age=impulse.z;
    if(impulse.w<=0. || age>3.8)return 0.;
    vec2 p=(point-impulse.xy)/impulse.w;
    float radius=length(p);
    float delta=radius-age;
    if(abs(delta)>1.08)return 0.;
    float wave=13.75*delta+.12*capillary;
    float line=pow(.5+.5*cos(wave+.93),12.);
    float front=p.y/max(.01,radius);
    float strength=mix(.26,1.,abs(front))*(.42+.63*capillary);
    float birth=smoothstep(0.,.074,age)*(1.-smoothstep(2.15,3.7,age));
    float travel=exp(-3.2*delta*delta-.92*age);
    return strength*line*birth*travel*(1.-smoothstep(.12,.4,footprint));
}

// Optional diagnostic pass. Warm facets face the viewer, cold facets face
// the opposite shore. The normal is the one that actually steers the ray.
vec3 facetColor(vec3 n) {
    vec3 cool=vec3(.009,.045,.16);
    vec3 front=vec3(1.35,.386,.078);
    vec3 level=vec3(.021,.248,.372);
    vec3 shade=mix(cool,level,smoothstep(-.147,.012,n.z));
    shade=mix(shade,front,smoothstep(.012,.141,n.z));
    return shade*clamp(.93+3.54*n.x,.41,1.73);
}
