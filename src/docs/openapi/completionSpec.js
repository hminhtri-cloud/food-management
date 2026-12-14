module.exports=(spec,admin=false)=>{
 const id={type:'integer',minimum:1},str={type:'string'},qty={type:'number',minimum:0,exclusiveMinimum:true,multipleOf:0.01},date={type:'string',format:'date'};
 const obj=(properties,required=[])=>({type:'object',properties,...(required.length?{required}:{})});
 const path=(name='id')=>({name,in:'path',required:true,schema:id});
 const query=(name,schema)=>({name,in:'query',schema});
 const pages=[query('page',{...id,default:1}),query('limit',{...id,maximum:100,default:20}),query('search',str)];
 const dates=[query('from',date),query('to',date)];
 const key={name:'Idempotency-Key',in:'header',required:true,schema:{type:'string',format:'uuid'}};
 const operation=(tag,summary,{parameters=[],request,created=false,description,publicRead=false,multipart=false}={})=>({tags:[tag],summary,description,security:publicRead?[]:[{bearerAuth:[]}],parameters,
 ...(request?{requestBody:{required:true,content:{[multipart?'multipart/form-data':'application/json']:{schema:request}}}}:{}),
 responses:Object.fromEntries([[200,'Thành công'],...(created?[[201,'Đã tạo']]:[]),[400,'Dữ liệu sai'],[401,'Phiên không hợp lệ'],[403,'Sai quyền'],[404,'Không tìm thấy'],[409,'Xung đột trạng thái'],[413,'Quá dung lượng'],[429,'Quá hạn mức, xem Retry-After'],[503,'Chưa cấu hình dịch vụ hoặc dịch vụ tạm lỗi']].map(([code,description])=>[code,{description}]))});
 const add=(url,method,tag,summary,options)=>{spec.paths[url]||={};spec.paths[url][method]=operation(tag,summary,options);};
 const authTag=admin?'Admin sessions':'Sessions';
 add('/api/auth/sessions','get',authTag,'Các phiên đang hoạt động của tôi',{description:'Không trả token/hash. current được xác định từ sid trong access token mới.'});
 add('/api/auth/sessions/{id}','delete',authTag,'Thu hồi một phiên',{parameters:[path()],description:'Chỉ phiên của mình. Access token có sid bị vô hiệu ngay.'});
 add('/api/auth/logout-all','post',authTag,'Đăng xuất toàn bộ thiết bị',{request:obj({currentPassword:str},['currentPassword']),description:'Xác nhận mật khẩu; thu hồi refresh và tăng token version, kể cả phiên hiện tại.'});
 for(const action of ['request','confirm'])add(`/api/auth/verification/${action}`,'post',authTag,action==='request'?'Gửi OTP xác minh liên hệ hiện tại':'Xác minh liên hệ bằng OTP',{
 request:obj({channel:{type:'string',enum:['EMAIL','SMS']},...(action==='confirm'?{otp:{type:'string',pattern:'^\\d{6}$'}}:{})},action==='confirm'?['channel','otp']:['channel']),
 description:'OTP 5 phút, cooldown 60 giây, tối đa 5 lần sai. Không trả OTP. Xác minh là thông tin hồ sơ, chưa bắt buộc để dùng các API hiện có. SMS cần cấu hình Twilio.'});
  add('/api/uploads/images','post','Images','Upload ảnh JPEG/PNG/WebP',{created:true,multipart:true,request:obj({image:{type:'string',format:'binary'}},['image']),description:'Tối đa 5 MB/16 triệu pixel; decode và chuyển WebP, bỏ metadata. Trả image:{id,url,size,contentType}. Dùng url cho avatarUrl/imageUrl. URL tương đối nếu chưa đặt PUBLIC_BASE_URL. 30 ảnh/giờ/tài khoản.'});
 add('/api/uploads/images/{id}','delete','Images','Xóa ảnh chưa được sử dụng của tôi',{parameters:[{...path(),schema:{type:'string',format:'uuid'}}],description:'409 nếu đang gắn với hồ sơ/công thức. Thay ảnh bằng upload mới rồi cập nhật URL; xóa ảnh cũ hoặc chạy maintenance sau 24 giờ.'});
 add('/uploads/{id}','get','Images','Đọc ảnh công khai',{parameters:[{...path(),schema:{type:'string',format:'uuid'}}],publicRead:true});
 if(admin){
  const category='/api/admin/ingredient-categories';
  add(category,'get','Admin categories','Danh sách nhóm nguyên liệu',{parameters:pages});
  add(category,'post','Admin categories','Tạo nhóm nguyên liệu',{created:true,request:obj({name:{...str,maxLength:100}},['name'])});
  add(`${category}/{id}`,'get','Admin categories','Chi tiết nhóm',{parameters:[path()]});
  add(`${category}/{id}`,'put','Admin categories','Sửa tên nhóm',{parameters:[path()],request:obj({name:{...str,maxLength:100}},['name'])});
  add(`${category}/{id}`,'delete','Admin categories','Xóa nhóm chưa sử dụng',{parameters:[path()]});
  add('/api/admin/reviews','get','Admin reviews','Danh sách đánh giá để kiểm duyệt',{parameters:[...pages,query('visible',{type:'boolean'})]});
  add('/api/admin/reviews/{id}/visibility','patch','Admin reviews','Ẩn/hiện đánh giá',{parameters:[path()],request:obj({visible:{type:'boolean'}},['visible'])});
  return spec;
 }
  for(const [route,summary] of [['recognize-ingredients','Nhận diện nguyên liệu từ ảnh'],['scan-receipt','Đọc nguyên liệu trên hóa đơn']])
    add(`/api/ai/${route}`,'post','AI',summary,{multipart:true,request:obj({image:{type:'string',format:'binary'}},['image']),description:'JPEG/PNG/WebP tối đa 5 MB/16 triệu pixel. 20 yêu cầu AI/giờ/user. Trả recognition:{model,items,requiresConfirmation:true}; chưa ghi kho. Tên không khớp chính xác danh mục có ingredientId:null; chọn lại nguyên liệu chuẩn trên Android. Không đoán lượng hoặc hạn dùng. 503 nếu thiếu GEMINI_API_KEY; 502 nếu provider trả sai dữ liệu; 504 nếu quá 30 giây.'});
  add('/api/ai/chat','post','AI','Tư vấn món ăn và bảo quản theo tủ cá nhân',{request:obj({message:{...str,maxLength:2000},history:{type:'array',maxItems:12,items:obj({role:{type:'string',enum:['user','assistant']},content:{...str,maxLength:2000}},['role','content'])}},['message']),description:'Trả chat:{model,reply,advisoryOnly:true}. Chỉ tư vấn, không ghi dữ liệu. Gửi tối đa 60 lô còn hạn của user đang đăng nhập và khẩu vị/dị ứng tới Gemini, không gửi email/phone/token. Không lưu hội thoại. 20 yêu cầu AI/giờ/user dùng chung ảnh/hóa đơn.'});
  add('/api/ai/import','post','AI','Lưu nguyên liệu đã được người dùng xác nhận',{parameters:[key],created:true,request:obj({items:{type:'array',minItems:1,maxItems:50,items:obj({ingredientId:id,quantity:qty,unit:{...str,maxLength:30,nullable:true},expiresAt:{...date,nullable:true}},['ingredientId','quantity'])}},['items']),description:'Atomic, chỉ ghi tủ của JWT. Unit bỏ trống dùng default_unit danh mục, cuối cùng g nếu chưa cấu hình; không tự chuyển số quả sang kg. Không cần key AI. Cùng user/key/body trả lại kết quả cũ (200), kể cả lô đã được xóa sau đó; không tạo lại lô. Khác nội dung cùng key trả 409. Lần đầu 201. Không tự ghi từ nhận diện khi chưa được người dùng xác nhận.'});
  add('/api/fridge/{id}/adjustments','post','Food waste','Ghi nhận sử dụng hoặc bỏ nguyên liệu',{parameters:[path(),key],created:true,request:obj({quantity:qty,reason:{type:'string',enum:['USED','EXPIRED','SPOILED','OTHER']},note:{...str,maxLength:1000}},['quantity','reason']),description:'Trừ lượng trong ĐƠN VỊ LÔ, giữ snapshot, transaction và chống retry trừ lặp. USED không tính là lãng phí.'});
  add('/api/fridge/adjustments','get','Food waste','Lịch sử điều chỉnh của tôi',{parameters:[...pages,...dates]});
  add('/api/fridge/clear','post','Fridge','Dọn các lô tủ cá nhân đã xác nhận',{request:obj({items:{type:'array',maxItems:5000,items:obj({id,quantity:{type:'number',minimum:0,multipleOf:0.01},unit:str,expiresAt:{...date,nullable:true}},['id','quantity','unit','expiresAt'])}},['items']),description:'Snapshot nguyên lô. Transaction kiểm tra quantity/unit/expiresAt, 409 nếu khác và không xóa gì. Chỉ xóa ID thuộc JWT; lô thêm sau snapshot giữ nguyên. Retry ID đã xóa là no-op; không xóa lịch nấu/thực đơn/tủ chung. Đây là dọn kho, không tự ghi nhận là đã ăn hoặc hao hụt.'});
 add('/api/statistics/food-waste','get','Food waste','Thống kê lượng bỏ đi',{parameters:dates,description:'Mặc định 30 ngày, tối đa 366 ngày theo UTC. Nhóm theo ngày, nhóm nguyên liệu, lý do và nhóm đơn vị. Quy đổi g/kg về g, ml/l về ml; không cộng các nhóm đơn vị khác nhau.'});
  const planFields={recipeId:id,plannedDate:date,meal:{type:'string',enum:['BREAKFAST','LUNCH','DINNER','SNACK']},servings:{...id,maximum:100,default:1},note:{...str,maxLength:1000,nullable:true}};
  add('/api/pantry-settings','get','Preferences','Đồ bếp mặc định có sẵn',{description:'Trả pantryEnabled và danh mục gia vị/gạo được giả định có sẵn. Không tạo tồn kho giả. Mặc định true.'});
  add('/api/pantry-settings','put','Preferences','Bật/tắt đồ bếp có sẵn',{request:obj({pantryEnabled:{type:'boolean'}},['pantryEnabled']),description:'Áp dụng đồng nhất cho gợi ý, giữ chỗ, lập lịch, mua sắm và nấu. Tắt để tính lượng thật cho gạo/gia vị.'});
  add('/api/meal-plans/generate','post','Meal plans','Xếp thực đơn ngẫu nhiên, chỉ xem trước',{request:obj({startDate:date,days:{...id,maximum:14},meals:{type:'array',minItems:1,maxItems:4,uniqueItems:true,items:planFields.meal},mode:{type:'string',enum:['FRIDGE','ANY']},includeDessert:{type:'boolean',default:true},servings:planFields.servings},['startDate','days','meals','mode']),description:'Trả days[{date,revision,retained,plans}],mode,warnings. Không ghi DB. FRIDGE chỉ chọn món đủ nguyên liệu, không dùng tồn kho hai lần; ANY tạo nhu cầu mua sau xác nhận. Tôn trọng dị ứng/kiêng ăn, giữ nguyên ngày đã có thực đơn.'});
  add('/api/meal-plans/generate/confirm','post','Meal plans','Xác nhận thực đơn và tạo danh sách cần mua',{parameters:[key],created:true,request:obj({mode:{type:'string',enum:['FRIDGE','ANY']},days:{type:'array',minItems:1,maxItems:14,items:obj({date,revision:{type:'string',pattern:'^[a-f0-9]{64}$'},retained:{type:'boolean'},plans:{type:'array',maxItems:12,items:obj({recipeId:id,meal:planFields.meal,servings:planFields.servings},['recipeId','meal','servings'])}},['date','revision','retained','plans'])}},['mode','days']),description:'Transaction một lần cho mọi ngày và shopping. 409 nếu revision cũ, không ghi đè. Retry cùng UUID/body không tạo lịch hoặc danh sách mua trùng. Trả createdPlans,days,shopping:{items,period,warnings}; app mở danh sách cần mua ngay.'});
  const generation=spec.paths['/api/meal-plans/generate'].post;
  Object.assign(generation.requestBody.content['application/json'].schema.properties,{
    cuisine:{type:'string',enum:['ALL','VIETNAMESE','INTERNATIONAL'],default:'ALL'},
    source:{type:'string',enum:['ALL','FAVORITES','COOKED'],default:'ALL'},
    regionIds:{type:'array',maxItems:30,items:id},
    excludeRecipeIds:{type:'array',maxItems:168,items:id},
    mealCourses:obj(Object.fromEntries(['BREAKFAST','LUNCH','DINNER','SNACK'].map(meal=>[meal,obj(Object.fromEntries(['SAVORY','SOUP','VEGETABLE','SALAD','STAPLE','SNACK','DESSERT','DRINK','OTHER'].map(type=>[type,{type:'integer',minimum:0,maximum:4}])))]))),
    previewReservations:{type:'array',maxItems:168,items:obj({date,recipeId:id,servings:planFields.servings},['date','recipeId','servings'])},
  });
  generation.description+=' Bộ lọc cuisine/regionIds/source là bắt buộc khớp khi có chọn, không tự nới. mealCourses chọn số món mỗi loại ở từng bữa đã bật: ít nhất 1/bữa, tổng tối đa 12/ngày, thay mặc định cũ. Đổi riêng ngày xem trước: generate days=1, excludeRecipeIds của ngày cũ, previewReservations cho các ngày chưa lưu còn lại để FRIDGE không lấy lại kho đã dành; thay đúng ngày trên client. 422 khi không tìm được món hoặc không đủ giữ kho. Không ghi đè ngày đã lưu.';
 add('/api/meal-plans','get','Meal plans','Thực đơn của tôi trong khoảng ngày',{parameters:[...pages,...dates],description:'Mặc định 30 ngày gần nhất; truyền from/to của tuần cần xem. Recipe bị xóa vẫn giữ tên snapshot.'});
 add('/api/meal-plans','post','Meal plans','Thêm món vào thực đơn',{created:true,request:obj(planFields,['recipeId','plannedDate','meal'])});
 add('/api/meal-plans/{id}','patch','Meal plans','Sửa một phần thực đơn',{parameters:[path()],request:{...obj(planFields),minProperties:1}});
 add('/api/meal-plans/{id}','delete','Meal plans','Xóa món khỏi thực đơn',{parameters:[path()]});
 add('/api/meal-plans/shopping-list','post','Meal plans','Gom nhu cầu mua cho nhiều bữa',{created:true,request:obj({from:date,to:date},['from','to']),description:'Tối đa 31 ngày. Phân bổ tồn kho theo ngày nấu và hạn dùng; mỗi phần tồn kho chỉ dùng một lần. Tính cả các mục chưa chuyển trong danh sách mua; gọi lại không cộng lặp cùng nhu cầu. Thiếu công thức trả 409. Món dùng định lượng hiện tại, mỗi công thức là 1 phần cơ sở.'});
 add('/api/recipes/{id}/my-review','put','Reviews','Tạo/sửa đánh giá của tôi',{parameters:[path()],request:obj({rating:{...id,maximum:5},comment:{...str,maxLength:2000,nullable:true}},['rating']),description:'Một tài khoản một đánh giá/món. Sửa không tự hiện lại nhận xét bị Admin ẩn.'});
 add('/api/recipes/{id}/my-review','delete','Reviews','Xóa đánh giá của tôi',{parameters:[path()]});
 add('/api/recipes/{id}/reviews','get','Reviews','Danh sách đánh giá công khai',{parameters:[path(),...pages],description:'Chỉ đánh giá visible; không trả email/SĐT của người viết. Tên công khai fullName, Android phải hiển thị comment dạng text.'});
  add('/api/dish-types','get','Recipes','Phân loại món: mặn, canh/súp, rau, gỏi, tinh bột, ăn nhẹ, tráng miệng, đồ uống, khác');
  add('/api/meal-plans/day','get','Meal plans','Đọc toàn bộ các bữa của một ngày',{parameters:[query('date',date)],description:'Trả date, plans và revision. Không phân trang, tối đa 100 món khi soạn ngày.'});
  add('/api/meal-plans/preview','post','Meal plans','Xếp món theo nguyên liệu còn lại sau giữ chỗ',{request:obj({date,meal:{type:'string',enum:['BREAKFAST','LUNCH','DINNER','SNACK']},plans:{type:'array',maxItems:100,items:obj({id,recipeId:{...id,nullable:true},meal:str,servings:{...id,maximum:100}},['recipeId','meal','servings'])},search:str,dishType:{type:'string'},page:id,limit:{...id,maximum:100}},['date','plans']),description:'Chỉ xem trước, không ghi DB/trừ kho. Thay thực đơn đã lưu của ngày bằng draft, tính cùng mọi thực đơn từ hôm nay chưa nấu. FEFO, lô phải còn hạn đến ngày nấu, không quy đổi khác nhóm đơn vị. matchPercentage theo loại giảm dần; hòa thì quantityMatchPercentage, canCook, tên/ID. Món đã chọn được tính lại với phần giữ chỗ của chính nó. reservationNeeds gồm lượng cần/đã dành/còn thiếu, nhãn RESERVED/MISSING/EXPIRED. Tủ lạnh GET bổ sung reservedQuantity/freeQuantity/reservationStatus. POST cooking-sessions nhận planId tùy chọn để nấu đúng phần giữ chỗ và đánh dấu kế hoạch đã nấu, không giữ chỗ lần nữa.'});
  add('/api/meal-plans/day','put','Meal plans','Lưu nhiều món cho nhiều bữa trong một lần',{request:obj({date,revision:{type:'string',pattern:'^[a-f0-9]{64}$'},plans:{type:'array',maxItems:100,items:obj({id,recipeId:{...id,nullable:true},meal:{type:'string',enum:['BREAKFAST','LUNCH','DINNER','SNACK']},servings:{...id,maximum:100},note:{...str,nullable:true,maxLength:1000}},['recipeId','meal','servings'])}},['date','revision','plans']),description:'Thay thế toàn bộ ngày trong transaction, giữ ID hiện có. Nhiều món trong mỗi bữa; cùng món ở bữa khác được phép. Không lặp món trong một bữa. Mảng rỗng xóa ngày. 409 khi revision cũ, không ghi đè thiết bị khác. Retry cùng nội dung không tạo bản ghi trùng.'});
  const dishType={type:'string',enum:require('../../modules/catalog/dishTypes').types.map(type=>type.code)};
  const cuisine={type:'string',enum:['VIETNAMESE','INTERNATIONAL','ALL']};
  spec.paths['/api/meal-plans/preview'].post.requestBody.content['application/json'].schema.properties.cuisine=cuisine;
  spec.paths['/api/meal-plans/preview'].post.requestBody.content['application/json'].schema.properties.sort={type:'string',enum:['match','frequent','name']};
  spec.paths['/api/meal-plans/preview'].post.description+=' Lọc cuisine không xóa draft hoặc phần giữ chỗ của các món thuộc mục khác. reservationNeeds có thể có UNSPECIFIED, requiredQuantity/missingQuantity=null, measureText nguyên văn nguồn. Không đoán lượng để giữ chỗ/nấu tự động.';
  for(const url of ['/api/recipes','/api/recipes/recommendations','/api/favorites'])if(spec.paths[url]?.get){spec.paths[url].get.parameters||=[];spec.paths[url].get.parameters.push(query('cuisine',cuisine));}
  for(const url of ['/api/recipes','/api/recipes/recommendations','/api/favorites'])if(spec.paths[url]?.get){spec.paths[url].get.parameters||=[];spec.paths[url].get.parameters.push(query('dishType',dishType));}
  for(const url of ['/api/recipes','/api/recipes/recommendations'])if(spec.paths[url]?.get)spec.paths[url].get.parameters.push(query('sort',{type:'string',enum:['match','frequent','name']}));
  if(spec.paths['/api/fridge']?.get){spec.paths['/api/fridge'].get.parameters||=[];spec.paths['/api/fridge'].get.parameters.push(query('includeEmpty',{type:'boolean',default:false}),query('group',{type:'string',enum:['FRUIT','VEGETABLE','MEAT','SEAFOOD','DAIRY','STAPLE','OTHER']}));}
  add('/api/recipes/{id}/my-review','get','Reviews','Đọc đánh giá của tôi kể cả khi bị ẩn',{parameters:[path()],description:'Trả review:null nếu chưa viết. Không đọc được đánh giá riêng của tài khoản khác.'});
  add('/api/shopping-list/move-to-fridge','post','Shopping list','Chuyển nhiều mục vào tủ trong một transaction',{request:obj({items:{type:'array',minItems:1,maxItems:500,items:obj({id,quantity:qty,expiresAt:{...date,nullable:true}},['id'])}},['items']),description:'Mỗi mục có lượng thực mua và hạn riêng. ID không lặp, chỉ mục của mình. Nếu một mục không hợp lệ, không chuyển bất kỳ mục nào. Mục đã chuyển được bỏ qua khi gửi lại.'});
  add('/api/households','get','Households','Các gia đình tôi tham gia');
  add('/api/households','post','Households','Tạo gia đình và trở thành chủ',{created:true,request:obj({name:{...str,maxLength:100}},['name'])});
  add('/api/households/join','post','Households','Tham gia gia đình bằng mã mời',{request:obj({inviteCode:{...str,pattern:'^[a-f0-9]{24}$'}},['inviteCode']),description:'Mã 7 ngày. Tối đa 100 thành viên/gia đình. Tham gia lặp không tạo trùng. 30 yêu cầu/giờ/tài khoản.'});
  add('/api/households/{id}','get','Households','Thành viên và chi tiết gia đình',{parameters:[path()],description:'Chỉ thành viên được đọc. Không trả email, số điện thoại hoặc hash mã mời.'});
  add('/api/households/{id}','patch','Households','Chủ gia đình đổi tên',{parameters:[path()],request:obj({name:{...str,maxLength:100}},['name'])});
  add('/api/households/{id}','delete','Households','Chủ gia đình xóa gia đình và tủ chung',{parameters:[path()]});
  add('/api/households/{id}/invite','post','Households','Tạo mã mời mới, thu hồi mã cũ',{parameters:[path()],request:obj({}),description:'Chỉ chủ gia đình. Mã chỉ trả trong lần tạo; database lưu SHA-256. Chia sẻ mã qua kênh riêng.'});
  add('/api/households/{id}/invite','delete','Households','Thu hồi mã mời hiện tại',{parameters:[path()]});
  add('/api/households/{id}/transfer','post','Households','Chuyển quyền cho thành viên đang hoạt động',{parameters:[path()],request:obj({userId:id},['userId']),description:'Chủ cũ trở thành thành viên, mã mời cũ bị thu hồi.'});
  add('/api/households/{id}/members/{userId}','delete','Households','Rời gia đình hoặc chủ xóa thành viên',{parameters:[path(),path('userId')],description:'Chủ không được rời trước khi chuyển quyền hoặc xóa gia đình.'});
  const stockFields={ingredientId:id,quantity:{type:'number',minimum:0,multipleOf:0.01,maximum:99999999.99},unit:{...str,maxLength:30},expiresAt:{...date,nullable:true}};
  add('/api/households/{id}/fridge','get','Households','Nguyên liệu tủ chung',{parameters:[path()],description:'Dữ liệu riêng với tủ cá nhân; tất cả thành viên được đọc và sửa. Không tự dùng tồn kho này cho gợi ý/nấu cá nhân.'});
  add('/api/households/{id}/fridge','post','Households','Thành viên thêm nguyên liệu vào tủ chung',{parameters:[path()],created:true,request:obj({...stockFields,quantity:qty},['ingredientId','quantity','unit'])});
  add('/api/households/{id}/fridge/{itemId}','put','Households','Cập nhật lượng, đơn vị, hạn của lô chung',{parameters:[path(),path('itemId')],request:obj(stockFields,['quantity','unit'])});
  add('/api/households/{id}/fridge/{itemId}','delete','Households','Thành viên xóa lô khỏi tủ chung',{parameters:[path(),path('itemId')]});
  for(const url of ['/api/recipes','/api/recipes/recommendations','/api/favorites','/api/recipes/{id}']){
 const get=spec.paths[url]?.get;if(!get)continue;get.parameters||=[];
 get.parameters.push(query('servings',{...id,maximum:100,default:1}));if(!url.endsWith('{id}'))get.parameters.push(query('canCook',{type:'boolean'}));
 get.description=(get.description||'')+' Bổ sung canCook, quantityCheckStatus, missingQuantities, averageRating, reviewCount. CanCook dùng đúng thuật toán FEFO/quy đổi/độ chia của API nấu; % khớp vẫn theo loại nguyên liệu.';
 }
 for(const action of ['forgot-password','reset-password']){
 const op=spec.paths[`/api/auth/${action}`]?.post;if(op){op.description=(op.description||'')+' Hỗ trợ SMS bằng phone thay email; dùng đúng định dạng SĐT đã lưu. Không gửi đồng thời cả hai. SMS cần Twilio; thiếu cấu hình trả 503.';
 const schema=op.requestBody?.content?.['application/json']?.schema;if(schema){delete schema.required;schema.properties||={};schema.properties.phone={type:'string',example:'0901234567'};schema.oneOf=[{required:['email'],not:{required:['phone']}},{required:['phone'],not:{required:['email']}}];}}
 }
 return spec;
};
