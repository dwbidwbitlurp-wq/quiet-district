// Texture authoring tool. Rasterizes each UV chart, evaluates the coat in
// undeformed 3D space, and expands chart gutters before image compression.
// All color values are intended as sRGB albedo, not pre-lit final pixels.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <limits>
#include <string>
#include <vector>

using std::max; using std::min; using std::abs; using std::sqrt;
using std::exp; using std::sin; using std::cos;
struct V {
    float x=0,y=0,z=0;
    V operator+(V b)const{return {x+b.x,y+b.y,z+b.z};}
    V operator-(V b)const{return {x-b.x,y-b.y,z-b.z};}
    V operator*(float f)const{return {x*f,y*f,z*f};}
    V operator*(V f)const{return {x*f.x,y*f.y,z*f.z};}
    V operator/(float f)const{return {x/f,y/f,z/f};}
};
float dot(V a,V b){ return a.x*b.x+a.y*b.y+a.z*b.z; }
V unit(V a){return a/sqrt(max(1.e-14f,dot(a,a)));}
float saturate(float t){return min(1.f,max(0.f,t));}
template<typename T> T mix(T a,T b,float t){return a+(b-a)*t;}
float sq(float t){return t*t;}
float smooth(float a,float b,float t){t=saturate((t-a)/(b-a));return t*t*(3-2*t);}
float smin(float a,float b,float k){return min(a,b)-.25f*sq(max(0.f,k-abs(a-b)))/k;}
uint32_t mixhash(uint32_t x){
    x^=x>>16; x*=0x7feb352dU; x^=x>>15; x*=0x846ca68bU; x^=x>>16; return x;
}
float hashed(uint32_t x,uint32_t y,uint32_t z){
    return (mixhash(x*0x738a44c7U+y*0x1af38629U+z*0xc751d85dU)&0xffffffU)*(2.f/16777215.f)-1.f;
}
float noise(V u){
    int i=(int)std::floor(u.x),j=(int)std::floor(u.y),k=(int)std::floor(u.z);
    float x=smooth(0,1,u.x-i), y=smooth(0,1,u.y-j), z=smooth(0,1,u.z-k);
    float a=mix(mix(hashed(i,j,k),hashed(i+1,j,k),x),mix(hashed(i,j+1,k),hashed(i+1,j+1,k),x),y);
    float b=mix(mix(hashed(i,j,k+1),hashed(i+1,j,k+1),x),mix(hashed(i,j+1,k+1),hashed(i+1,j+1,k+1),x),y);
    return mix(a,b,z);
}
V warp(V p){
    return {noise(p),noise(p+V{35.31f,-32.43f,0.52f}),noise(p+V{-20.57f,33.41f,-14.5f})};
}

struct Vertex {V p,n;float u,v;};
struct Face {uint32_t i,j,k;};
struct Seed {V p,n;float size,amount;};
struct Surface {V p,n;};
struct Coat {
    int N;
    bool head;
    std::vector<Vertex> vertices;
    std::vector<Face> faces;
    std::vector<Seed> seeds;
    std::vector<Surface> surface;
    std::vector<uint8_t> used;
    std::vector<uint8_t> image;
    std::string name;

    Coat(std::string path):name(path) {
        std::ifstream f("work/"+name+".bake",std::ios::binary);
        int nv=0,nf=0,ns=0;
        f.read((char*)&nv,4);f.read((char*)&nf,4);f.read((char*)&N,4);f.read((char*)&ns,4);
        if(nv<1||nv>100000||nf<1||nf>200000||N<64||N>4096||ns<4||ns>5000)
            throw std::runtime_error("Invalid bake geometry");
        vertices.resize(nv);faces.resize(nf);seeds.resize(ns);
        f.read((char*)vertices.data(),nv*sizeof(Vertex));
        f.read((char*)faces.data(),nf*sizeof(Face));
        f.read((char*)seeds.data(),ns*sizeof(Seed));
        if(!f)throw std::runtime_error("Incomplete bake geometry");
        head=name.find("head")==0;
        surface.resize(N*N);used.resize(N*N);image.resize(N*N*3);
    }

    void rasterize(){
        int clash=0,count=0;
        for(auto f:faces){
            auto a=vertices[f.i],b=vertices[f.j],c=vertices[f.k];
            a.u*=N; a.v*=N; b.u*=N; b.v*=N; c.u*=N; c.v*=N;
            float ax=a.u-c.u,ay=a.v-c.v,bx=b.u-c.u,by=b.v-c.v,d=ax*by-ay*bx;
            if(abs(d)<1.e-10)continue;
            for(int y=int(min({a.v,b.v,c.v}));y<=max({a.v,b.v,c.v});y++){
                for(int x=int(min({a.u,b.u,c.u}));x<=max({a.u,b.u,c.u});x++){
                    float dx=x+.5f-c.u, dy=y+.5f-c.v;
                    float h=(dx*by-dy*bx)/d,g=(dy*ax-dx*ay)/d,l=1.f-h-g;
                    if(min({h,g,l})<-.00001f)continue;
                    int i=(N-1-y)*N+x;
                    if(used[i])clash++;
                    surface[i]={a.p*h+b.p*g+c.p*l,unit(a.n*h+b.n*g+c.n*l)};
                    used[i]=1;count++;
                }
            }
        }
        std::cerr<<name<<": "<<count<<" covered texels, "<<clash<<" shared samples\n";
    }
    V shade(V p,V n)const{
        float x=p.x,y=p.y,z=abs(p.z);
        // Long, fine hairs and low-frequency undercoat. Spatial noise and
        // variable surface-seed radii avoid identical short repeats.
        V w=p*(head?3.55f:1.f);
        float whorl=.35f*sin(2.85f*w.y+2.f*w.x)+.16f*noise(w*4.f);
        V stroke=head?V{w.x*.48f,w.y+w.x*.23f,w.z}:V{w.x+w.y*whorl*.54f,w.y*.39f,w.z};
        float fur=.56f*noise(stroke*214.f)+.44f*noise(stroke*356.f);
        float soft=noise(w*13.f);
        float rough=noise(w*49.f);
        float edge=noise(w*161.f);
        V q=p+(warp(w*7.7f)*.0063f+warp(w*31.f)*.0029f+warp(w*102.f)*.00165f)*(head?.31f:1.f);
        // Three nearest sites in oriented surface space. A tangent-space
        // correction prevents the opposite leg or cheek from showing through.
        int a=0,b=0,c=0;
        float d1=1e6f,d2=1e6f,d3=1e6f;
        for(int i=0;i<int(seeds.size());++i){
            const auto &s=seeds[i];
            V direction=q-s.p;
            float ds=dot(direction,direction);
            if(ds>d3)continue;
            float penalty=max(0.f,.85f-dot(s.n,n));
            ds+=sq(s.size*.32f*penalty);
            if(ds>=d3)continue;
            if(ds<d1){d3=d2;c=b;d2=d1;b=a;d1=ds;a=i;}
            else if(ds<d2){d3=d2;c=b;d2=ds;b=i;}
            else {d3=ds;c=i;}
        }
        const Seed &near=seeds[a];
        float radius=near.size;
        float border1=.5f*(d2-d1)/sqrt(max(1.e-8f,dot(seeds[b].p-near.p,seeds[b].p-near.p)));
        float border2=.5f*(d3-d1)/sqrt(max(1.e-8f,dot(seeds[c].p-near.p,seeds[c].p-near.p)));
        float border=smin(border1,border2,.186f*radius)/radius;
        border+=.010f*rough+.010f*edge+.022f*fur;
        float value=near.amount;
        float variation=soft*.035f+rough*.034f+edge*.024f+fur*.125f;
        float fadeLeg=1.f-smooth(.4f,1.53f,y);
        float faceLight=head?smooth(-.37f,-.21f,x):1.f;
        float neck=smooth(2.66f,3.8f,y);
        float rim=head?.126f:.059f+.032f*fadeLeg+.011f*neck;
        float dark=smooth(rim-.014f,rim+.008f,border);
        V cream=mix(V{226,197,153},V{251,231,191},.51f+.49f*soft);
        V darkSpot=mix(V{111,50,24},V{175,97,46},.48f+value*.415f+.09f*soft);
        // Ginger hair along the raised edge of each patch.
        float spotEdge=1.f-smooth(rim,rim+.085f,border);
        darkSpot=mix(darkSpot,V{184,108,57},.38f*spotEdge);
        darkSpot=darkSpot*(1.f+.064f*noise(w*17.f+V{0,6,2}));
        V color=mix(cream,darkSpot,dark);
        if(!head){
            float legLight=(1.f-smooth(.14f,1.35f,y))*(.7f+.25f*soft);
            float inside=1.f-smooth(.047f,.202f,z);
            float chest=1.f-smooth(1.61f,1.88f,y);
            float belly=(1.f-smooth(1.70f,1.91f,y))*(1-smooth(.345f,.67f,abs(x)));
            color=mix(color,V{232,208,173},saturate(.89f*belly+.82f*inside*chest+legLight));
            color=color*(1.f-.125f*chest*inside-.088f*belly);
            // Knees and ankle folds pick up dust, as does the tail root.
            float joint=exp(-sq((y-(x<0?1.014f:1.123f))/.112f));
            color=mix(color,V{145,106,77},.19f*joint);
            float soil=smooth(.42f,.055f,y+.035f*rough);
            color=mix(color,V{108,78,56},soil*.47f);
            // Softer markings just below the hinge of the moving cheek.
            float skull=smooth(4.20f,4.52f,y+.023f*soft+.008f*rough);
            float chin=smooth(-1.32f,-1.45f,x)*smooth(4.14f,4.36f,y);
            color=mix(color,V{208,159,104},skull*.76f);
            color=mix(color,V{226,199,160},chin*.65f);
            color=color*(1.f-.08f*skull);
            // The softer, sun-faded guard hairs beside the crest are honey
            // brown. The pattern wraps both sides of the neck, independent of
            // viewing angle. Pigment only: the scene still casts the shadows.
            float collar=smooth(2.20f,2.91f,y)*(1.f-smooth(4.18f,4.52f,y));
            float tips=smooth(-.12f,.86f,.91f*n.x+.39f*n.y+.057f*rough+.123f*fur)*collar;
            float throat=smooth(-.21f,-.89f,n.x-.066f*rough)*collar;
            color=color*(1.f-.037f*throat);
            color=mix(color,V{243,180,111},tips*(.091f+.277f*dark));
            color=color*(1.f+.071f*tips);
            // Darker hairs grow where the mane comes out of the skin.
            float spine=smooth(.063f,.012f,z)*smooth(2.82f,3.02f,y)*smooth(.58f,.96f,n.x);
            color=mix(color,V{75,40,22},spine*.82f);
        } else {
            // Honey-coloured face, pale forehead, dark brows, muzzle and lips.
            float horn=smooth(.169f,.248f,y);
            float jaw=1.f-smooth(-.19f,-.12f,y+rough*.015f);
            float cheek=.56f+.13f*soft;
            color=mix(V{214,177,128},color,cheek*faceLight*(1.f-horn)*(1.f-jaw));
            float blaze=exp(-sq(z/.047f))*smooth(-.36f,-.11f,x)*(1.f-horn);
            color=mix(color,V{238,212,174},.56f*blaze);
            float eyeQ=sqrt(sq((x+.127f)/.065f)+sq((y-.066f)/.045f)+sq((z-.16f)/.07f));
            float orbit=smooth(1.27f,.72f,eyeQ+rough*.065f);
            color=mix(color,V{242,224,190},.84f*smooth(1.89f,1.28f,eyeQ));
            color=mix(color,V{67,40,25},.96f*orbit);
            float lowerLid=exp(-sq((eyeQ-.90f)/.077f))*smooth(.063f,.038f,y);
            color=mix(color,V{104,69,46},.32f*lowerLid);
            float under=smooth(-.07f,-.17f,y+soft*.019f)*(1.f-smooth(.10f,.13f,x));
            color=mix(color,V{239,220,186},.81f*under);
            float temple=exp(-sq((x-.10f)/.122f)-sq((y-.061f)/.117f));
            color=color*(1.f-.17f*temple);
            V oss=mix(V{171,117,65},V{72,42,29},smooth(.28f,.369f,y+rough*.014f));
            color=mix(color,oss,horn);
            float muzzle=smooth(-.397f,-.576f,x-abs(y+.14f)*.15f+.019f*soft+.011f*rough);
            color=mix(color,V{142,117,95},muzzle*.96f);
            float nost=sq((x+.551f)/.044f)+sq((y+.136f+.33f*(x+.551f))/.018f)+sq((z-.101f)/.032f);
            color=mix(color,V{40,24,17},smooth(1.75f,.39f,nost));
            float groove=-.198f+sq(x+.56f)+.035f*(x+.56f)-.012f*exp(-sq((x+.451f)/.05f))-.003f*cos(z*31.f);
            float mouth=smooth(.0115f,.0038f,abs(y-groove))*smooth(-.404f,-.44f,x);
            color=mix(color,V{42,24,16},mouth);
            // Areas of darker, almost leathery skin around the nostrils.
            float freckle=smooth(.47f,.71f,noise(w*49.f));
            color=mix(color,V{86,53,35},freckle*muzzle*.73f);
            float beard=smooth(-.24f,-.265f,y);
            color=mix(color,V{229,206,173},beard*.68f);
        }
        return color*(1.f+variation);
    }

    void bake(){
        #pragma omp parallel for schedule(dynamic,16)
        for(int y=0;y<N;y++){
            for(int x=0;x<N;x++){
                int i=y*N+x;if(!used[i])continue;
                V v=shade(surface[i].p,surface[i].n);
                auto channel=[](float x){return uint8_t(min(255.f,max(0.f,x+.5f)));};
                image[3*i]=channel(v.x);image[3*i+1]=channel(v.y);image[3*i+2]=channel(v.z);
            }
        }
        // Pad 10 pixels beyond chart edges. Remaining gaps are filled with a
        // neutral coat shade, never black, to avoid dark seams at distant mips.
        for(int pass=0;pass<12;pass++){
            for(int y=0;y<N;y++)for(int x=0;x<N;x++){
                int i=y*N+x;
                if(used[i])continue;
                int who=-1;
                for(int oy=-1;oy<=1;oy++)for(int ox=-1;ox<=1;ox++){
                    if(x+ox<0||x+ox>=N||y+oy<0||y+oy>=N)continue;
                    int j=i+oy*N+ox;
                    if(used[j]&&used[j]<=pass+1&&(who<0||ox==0||oy==0))who=j;
                }
                if(who<0)continue;
                for(int k=0;k<3;k++)image[3*i+k]=image[3*who+k];
                used[i]=pass+2;
            }
        }
        for(int i=0;i<N*N;i++)if(!used[i]){
            image[3*i]=175;image[3*i+1]=116;image[3*i+2]=73;
        }
        std::ofstream out("work/"+name+".ppm",std::ios::binary);
        out<<"P6\n"<<N<<" "<<N<<"\n255\n";
        out.write((char*)image.data(),image.size());
    }
};
int main(int argc,char **argv){
    for(int i=1;i<argc;++i){
        Coat animal(argv[i]);animal.rasterize();animal.bake();
    }
}
