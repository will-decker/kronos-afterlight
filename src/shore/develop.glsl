// The primary ray keeps the same sensor coordinates and crop as the film.
// More samples are spent on water and the machined edge than on the sky.
vec2 tapOffset(int i) {
    if(i==0)return vec2(-.375,-.125);
    if(i==1)return vec2(.125,-.375);
    if(i==2)return vec2(.375,.125);
    return vec2(-.125,.375);
}
void main(){
    float aspect=u.frame.x;
    vec2 xy=(st-.5)*u.frame.yz;
    xy.y/=aspect;
    vec3 forward=u.view.xyz;
    vec3 right=normalize(cross(forward,vec3(0.,1.,0.)));
    Shore w=Shore(u.eye.xyz,forward,right,u.view.w,normalize(vec3(.021,.128,-1.)),.0351,
        u.bufferSize.z,1./(u.view.w*u.frame.w),u.eye.w,aspect<1.);
    vec3 d=viewray(w,xy);
    vec3 c=vec3(0);
    float coc=smoothstep(.086,.32,-d.y/w.eye.y);
    float pixelStep=u.frame.y/u.bufferSize.x;
    vec3 line=rotate_axis(d,gate_yaw(w));
    vec3 origin=rotate_axis(w.eye-vec3(0.,6.,0.),gate_yaw(w));
    float delta=abs(length(origin.xy-line.xy*(origin.z/line.z))-8.76);
    int count=int(u.bufferSize.w+.5);
    if(d.y>.008 && delta>1.98)count=1;
    for(int j=0;j<8;j++){
        if(j>=count)break;
        float angle=float(j)*2.39996323;
        vec2 disk=vec2(cos(angle),sin(angle))*sqrt((float(j)+.5)/float(count));
        vec2 tap=count==1 ? vec2(0) : count==2?(j==0?vec2(-.23,-.25):vec2(.23,.25)):tapOffset(j%4);
        // Eight strata for the deliberate shutter exposure. A 3:8
        // permutation covers each column and row exactly once.
        if(count==8)tap=(vec2(float(j),float((j*3+1)%8))+.5)/8.-.5;
        c+=island_view(xy+tap*pixelStep,w,disk*(.003+.034*coc));
    }
    c/=float(count);
    float gap=length(d-w.sun);
    float glow=exp(-max(0.,gap-w.size)*54.);
    c+=vec3(.21,.109,.035)*glow + vec3(.039,.018,.007)*exp(-gap*7.0);
    vec3 printColor=grade(c,xy,aspect);
    float grain=fract(52.9829189*fract(dot(st*u.bufferSize.xy,vec2(.06711056,.00583715))));
    outColor=vec4(clamp(printColor+(grain-.5)*.0064,0.,1.),1.);
}
